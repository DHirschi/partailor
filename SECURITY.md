# Security

Please report security problems privately, not in a public issue: on GitHub, open the repository's **Security** tab
and choose **Report a vulnerability**. Include what you found, how to reproduce it and which version
(⚙︎ in the app shows the version).

Supported is the latest image (`ghcr.io/dhirschi/partailor:latest`); fixes are published there and in the Home
Assistant add-on.

## What to keep in mind when running Partailor Server

- Set a password (⚙︎) whenever others can reach the server. Without one, anyone on the network can use the app and
  your API key.
- The in-app update needs the Docker socket, which gives control over Docker on the host. It is only offered once a
  password is set.
- Do not expose the server directly to the internet; use a VPN or a reverse proxy with HTTPS.
