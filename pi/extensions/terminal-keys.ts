/**
 * terminal-keys: make Ctrl+H and Ctrl+J usable in terminals without extended keys.
 *
 * Terminals that speak the kitty keyboard protocol (kitty, ghostty, wezterm, foot, ...)
 * or xterm's modifyOtherKeys (tmux with extended-keys) report Ctrl+H / Ctrl+J as
 * their own key events. VTE terminals (Ptyxis, GNOME Terminal, ...) send the old
 * ASCII control bytes instead: Ctrl+H = 0x08 (BS) and Ctrl+J = 0x0A (LF). pi then
 * reads them as Backspace and Enter/newline, so the Ctrl+H/J cursor bindings in
 * keybindings.json never fire.
 *
 * In those terminals Backspace sends 0x7F and Enter sends 0x0D, so a lone 0x08 or
 * 0x0A can only come from Ctrl+H / Ctrl+J (or Ctrl+Backspace, which VTE also sends
 * as 0x08). This rewrites them into the CSI-u form a kitty-protocol terminal would
 * send. Pasted text is not affected (it arrives as one bracketed-paste event).
 * Nothing is rewritten while the kitty protocol is active, where a bare LF is a
 * terminal's custom Shift+Enter mapping.
 *
 * Disable with PI_LEGACY_CTRL_KEYS=0.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { isKittyProtocolActive } from "@earendil-works/pi-tui";

const REWRITES: Record<string, string> = {
	"\x08": "\x1b[104;5u", // Ctrl+H
	"\n": "\x1b[106;5u", // Ctrl+J
};

export default function terminalKeys(pi: ExtensionAPI) {
	if (process.env.PI_LEGACY_CTRL_KEYS === "0") return;
	let unsubscribe: (() => void) | undefined;

	pi.on("session_start", (_event, ctx) => {
		if (!ctx.hasUI) return;
		unsubscribe?.();
		unsubscribe = ctx.ui.onTerminalInput((data) => {
			const mapped = REWRITES[data];
			if (mapped === undefined || isKittyProtocolActive()) return undefined;
			return { data: mapped };
		});
	});

	pi.on("session_shutdown", () => {
		unsubscribe?.();
		unsubscribe = undefined;
	});
}
