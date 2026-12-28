# Keep deployment orchestration inside pi-doable

Provider choice must not change who can confirm a particular website revision or what rollback means. Rather than move release history and authorization into a separate extension, keep orchestration in pi-doable and defer provider differences to [internal adapters](../specs/deployment.md). This avoids a cross-extension trust boundary at the cost of less reuse outside Websites.
