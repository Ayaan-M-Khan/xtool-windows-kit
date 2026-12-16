# Security

## Reporting a problem

Please report security problems privately: on GitHub, open the repository's **Security** tab and choose **Report a vulnerability**. Don't open a public issue for them.

Fixes go into the latest release of the kit and of the iPhone Preview extension.

## What the kit does with your computer

**Admin rights.** `setup.ps1` asks Windows for admin rights (a UAC prompt) only to install WSL, to add or update the port forward, and, with `-AddFirewallRule`, to add the firewall rule. Each prompt runs one fixed command. The distro name you pass with `-Distro` must be a plain name.

**Passwords.** The kit never asks for, sees or stores a password. You type your Ubuntu password into `sudo` and your Apple ID into `xtool setup` yourself.

**The iPhone connection.** Apple Devices runs a service on `127.0.0.1:27015` that controls connected iPhones, and it has no password. The kit forwards WSL's gateway address to it so that Ubuntu can reach the phone. That address is only reachable from WSL, not from your network, but any program running in WSL can use the connection. When WSL's address changes, setup removes the old forward. The optional firewall rule only allows TCP port 27015 on WSL's network adapter.

**Downloads.** Everything is downloaded over HTTPS from the official source: swiftly and Swift from swift.org, xtool from its GitHub releases, packages from Ubuntu's archive, Apple Devices from the Microsoft Store. The kit doesn't check xtool's file against a checksum, because xtool doesn't publish one. To stay on a release you've chosen, set `XTOOL_VERSION`, for example `XTOOL_VERSION=1.24.0 bash linux/setup-ubuntu.sh`.

**Projects you didn't write.** Building an app runs its code: Swift package manifests and build plugins run on your computer, and so do VS Code tasks. The iPhone Preview extension's **Run on iPhone** button runs the project's `xtool dev: run on iPhone` task if the project has one. The extension is turned off in projects you haven't trusted in VS Code (Restricted Mode), so only trust projects whose code you'd run.

**Your Apple ID.** In `xtool setup`, login mode `1` (Apple ID and password) uses Apple's private sign-in APIs. xtool's authors suggest using a secondary Apple ID for it.
