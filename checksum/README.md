# RLA Checksum 1.0.0

An offline browser utility that computes the SHA-256 of a local file and compares it with a digest you supply. The interface supports English, Spanish, and Portuguese.

## Use

Open `index.html` directly in a compatible browser or install `rla-checksum-1.0.0.zip` through the Go4pp Shopping runtime. Choose a file, then optionally paste a trusted SHA-256. Files up to 256 MiB are processed in memory on the device.

The app uses the browser's Web Crypto API and works without network access. Web Crypto requires a secure browser context, such as HTTPS or localhost. Direct local file access also works in browsers that treat it as a secure context.

## Distribution

The ZIP contains the complete runtime as one `index.html`. This README, the [Apache-2.0 license](LICENSE), the [NOTICE](NOTICE), the [runtime contract](CONTRACT.md), and the [checksum list](SHA256SUMS.txt) accompany the source and distribution outside the ZIP.
