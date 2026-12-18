# Technical specification

GET /health reports database readiness. Authenticated GET /api/workspace returns the caller's role and scoped requests. POST /api/rfqs creates a draft. POST /api/rfqs/{id}/{publish,close,quote,award} applies an action. Encode the account password with encodeURIComponent as the bearer value. JSON request bodies are capped at 12 KiB. Draft payloads contain title, specification and quantity. Quote payloads contain decimal USD price as a string and integer lead_days. Award payloads contain supplier_id from an existing quote. Currency is converted to integer cents and multiplied by unit quantity without floating-point pricing.

## Buyer assistance and history

POST /api/rfqs/{id}/brief accepts an empty JSON object for closed requests with two or more quotes. POST /api/rfqs/{id}/draft-email accepts supplier_id and goal (price, delivery or both) for a closed request. Both endpoints use the stored quotes. GET /api/rfqs/{id}/history returns newest events first. Awards accept an optional reason of up to 500 characters. All four operations require buyer access.
