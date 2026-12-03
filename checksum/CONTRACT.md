# Marketplace ZIP contract

| Field | Value |
| --- | --- |
| App | RLA Checksum |
| Version | `1.0.0` |
| Archive | `rla-checksum-1.0.0.zip` |
| Entry | `index.html`, UTF-8 text |
| Archive format | ZIP, one stored entry, method 0 |
| Archive size | 8,124 bytes |
| Entry size | 8,006 bytes |
| Archive SHA-256 | `188c82fdaaa900000d0fd414102462a7c431d0eebc462753570fa18fb64b8d4f` |
| Entry SHA-256 | `a1d2b4bb20e0387d925a96e581fff420f749126629a9d9f406caea3aef8f833a` |

Serve the extracted entry as `text/html; charset=utf-8`. In the Shopping runtime, the app runs in an iframe with `sandbox="allow-scripts"`. Its origin can remain opaque. Web Crypto works inside that sandbox when the embedding origin is secure.

The document declares a Content Security Policy that denies network connections and permits only its own hashed JavaScript and CSS. For an HTTP policy restricting those resources, the allowed hashes are below. Serve the entry bytes unchanged so the hashes remain valid.

- Script `sha256-OdVD/x/KsdVD6JNwmtoNEVYli6dqci+awfrkpTmubj4=`
- Style `sha256-yyjoe2ep04jieYq/r2MqWlyYVDdw9MyZmAag3VSZSzM=`

A separate document URL can carry its own policy. An iframe using `srcdoc` inherits the embedding document's Content Security Policy, which must also permit the app's hashed blocks.

The app uses a file picker, a text field for an optional expected digest, and local Web Crypto. It needs no external resources, cookies, browser storage, cross-frame messages, popups, or connection to the ledger. The only non-document resource reference is an inline data favicon.
