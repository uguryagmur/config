#!/usr/bin/env python3
"""TLS front for the loopback-only llama server (standard library only).

home network --TLS--> LISTEN:PORT --plain TCP--> 127.0.0.1:UPSTREAM (llama, never exposed itself)

- Accepts only peers inside --allow (the home subnet); others are dropped before the TLS handshake.
- TLS 1.2+ (Fedora's system crypto policy applies on top), HTTP/1.1 only.
- Caps concurrent connections, times out slow handshakes and idle connections.
- Logs nothing about requests or clients - no chat content, no addresses. Only start-up and fatal errors.
"""
import argparse
import asyncio
import ipaddress
import signal
import ssl
import sys


def parse_args():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--listen", required=True, help="LAN IPv4 address to listen on (never 0.0.0.0)")
    p.add_argument("--port", type=int, default=8443)
    p.add_argument("--upstream-port", type=int, default=8080)
    p.add_argument("--allow", required=True, help="client subnet, e.g. 192.168.1.0/24")
    p.add_argument("--cert", required=True)
    p.add_argument("--key", required=True)
    p.add_argument("--max-conns", type=int, default=64)
    p.add_argument("--idle-timeout", type=float, default=3600, help="seconds without data (llama pings SSE every 30 s)")
    a = p.parse_args()
    a.listen_ip = ipaddress.ip_address(a.listen)
    if a.listen_ip.is_unspecified:
        p.error("refusing to listen on all addresses")
    a.allow_net = ipaddress.ip_network(a.allow, strict=False)
    if not a.allow_net.is_private:
        p.error(f"--allow {a.allow_net} is not a private network")
    return a


def make_tls_context(cert, key):
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.options |= ssl.OP_NO_COMPRESSION | ssl.OP_CIPHER_SERVER_PREFERENCE
    ctx.load_cert_chain(cert, key)
    ctx.set_alpn_protocols(["http/1.1"])
    return ctx


async def pipe(reader, writer, idle, eof_ok):
    """Copy bytes until EOF/error/idle timeout. On clean EOF, half-close if the target supports it."""
    clean = False
    try:
        while True:
            data = await asyncio.wait_for(reader.read(65536), idle)
            if not data:
                clean = True
                break
            writer.write(data)
            await writer.drain()
    except (asyncio.TimeoutError, ConnectionError, ssl.SSLError, OSError):
        pass
    if clean and eof_ok and writer.can_write_eof():
        try:
            writer.write_eof()
            return
        except OSError:
            pass
    writer.close()


async def main():
    a = parse_args()
    tls = make_tls_context(a.cert, a.key)
    slots = asyncio.Semaphore(a.max_conns)

    async def handle(c_reader, c_writer):
        peer = c_writer.get_extra_info("peername")
        try:
            ok = peer and ipaddress.ip_address(peer[0]) in a.allow_net
        except ValueError:
            ok = False
        if not ok or slots.locked():
            c_writer.transport.abort()
            return
        async with slots:
            u_writer = None
            try:
                await c_writer.start_tls(tls, ssl_handshake_timeout=10)
                u_reader, u_writer = await asyncio.open_connection("127.0.0.1", a.upstream_port)
                await asyncio.gather(
                    pipe(c_reader, u_writer, a.idle_timeout, eof_ok=True),    # client -> llama
                    pipe(u_reader, c_writer, a.idle_timeout, eof_ok=False),   # llama -> client
                )
            except (asyncio.TimeoutError, ConnectionError, ssl.SSLError, OSError):
                pass
            finally:
                for w in (c_writer, u_writer):
                    if w is not None:
                        w.close()

    server = await asyncio.start_server(handle, str(a.listen_ip), a.port, reuse_address=True, backlog=64)
    print(f"TLS front: https://{a.listen_ip}:{a.port}/ -> 127.0.0.1:{a.upstream_port} "
          f"(clients from {a.allow_net} only)", file=sys.stderr, flush=True)
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, stop.set)
    async with server:
        await stop.wait()


if __name__ == "__main__":
    asyncio.run(main())
