# Diagram patterns for data-flow reports

Use these conventions in every diagram of a report so readers learn them once. Validate with `node scripts/check-mermaid.mjs <report.md>`.

## Conventions

| Element | Mermaid | Meaning |
|---|---|---|
| `id(["text"])` | stadium | **source**: where the data enters (input, file, network, sensor, user) |
| `id["text"]` | rectangle | **function / transformation** (qualified name + file:line) |
| `id{"text"}` | rhombus | **decision** (branch predicate, dispatch, feature flag) |
| `id[("text")]` | cylinder | **store** (DB, cache, file, global/shared state, queue) |
| `id>"text"]` | flag | **sink / output** (response, file write, device, log) |
| `-->` with `\|"shape"\|` | solid arrow | main path; the label says what is passed (type / shape) |
| `-.->` with `\|"condition"\|` | dotted arrow | alternative path; the label says when it is taken |
| `==>` | thick arrow | hot path or the path the question is about |
| `subgraph` | box | module / layer / process / thread boundary |

Keep each diagram under ~40 nodes; split by layer or by path instead. Prefer `flowchart TD` (top-down): left-to-right layouts get wider than a terminal quickly, and pi then shows the source instead of the drawing. Quote every label that contains punctuation. Node ids: short, unique, no spaces (`parse`, `val1`), never `end`.

## 1. Data-flow overview (flowchart)

```mermaid
flowchart TD
    subgraph io["I/O layer"]
        src(["HTTP request<br/>JSON body"])
        out>"HTTP response"]
    end
    subgraph svc["Service layer"]
        parse["parseOrder()<br/>api/orders.ts:42"]
        check{"order.total > limit?"}
        price["applyPricing()<br/>pricing/rules.ts:88"]
        manual["queueForReview()<br/>review/queue.ts:15"]
    end
    subgraph data["Persistence"]
        db[("orders table")]
    end
    src -->|"raw JSON string"| parse
    parse -->|"Order {id, items[], total: cents}"| check
    check ==>|"no"| price
    check -.->|"yes: above limit"| manual
    price -->|"PricedOrder {+tax, +discount}"| db
    manual -.->|"ReviewTicket"| db
    db -->|"OrderRow"| out
```

## 2. Call stack (sequence diagram)

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant H as OrderHandler
    participant P as Pricing
    participant R as OrderRepo
    C->>H: POST /orders (JSON)
    activate H
    H->>H: parseOrder(body) returns Order
    alt total within limit
        H->>P: applyPricing(Order)
        P-->>H: PricedOrder
        H->>R: insert(PricedOrder)
        R-->>H: OrderRow
    else above limit
        H->>R: insertReview(Order)
    end
    Note over H,P: Order (cents, int) becomes PricedOrder (cents + tax)
    H-->>C: 201 Created (OrderRow as JSON)
    deactivate H
```

## 3. Shape evolution (class diagram)

One class per shape the data takes; arrows are labeled with the function that transforms it.

```mermaid
classDiagram
    class RawBody {
        string json
    }
    class Order {
        +string id
        +Item[] items
        +int totalCents
    }
    class PricedOrder {
        +string id
        +Item[] items
        +int totalCents
        +int taxCents
        +int discountCents
    }
    class OrderRow {
        +bigint id
        +int total_cents
        +timestamp created_at
    }
    RawBody --> Order : parseOrder()
    Order --> PricedOrder : applyPricing()
    PricedOrder --> OrderRow : OrderRepo.insert()
```

## 4. Lifecycle of one entity (state diagram)

```mermaid
stateDiagram-v2
    [*] --> Received
    Received --> Validated : parseOrder ok
    Received --> Rejected : schema error
    Validated --> Priced : applyPricing
    Validated --> InReview : total above limit
    InReview --> Priced : approved
    Priced --> Stored : insert
    Stored --> [*]
    Rejected --> [*]
```

## 5. Persisted data (ER diagram)

```mermaid
erDiagram
    ORDER ||--o{ ORDER_ITEM : contains
    ORDER {
        bigint id
        int total_cents
        timestamp created_at
    }
    ORDER_ITEM {
        bigint order_id
        string sku
        int qty
    }
```

## C / C++ specifics worth showing

- Ownership along the path: value copy, `const&`, raw pointer, `unique_ptr` move, `shared_ptr` share - put it in the edge label (`"Frame&& (moved)"`).
- Lifetime: where buffers are allocated and freed (note on the node), and which thread owns the data (subgraph per thread; queues as stores).
- Host/device transfers (CUDA): `cudaMemcpy` / kernel launches as transformations; device memory as a store inside a `GPU` subgraph.
