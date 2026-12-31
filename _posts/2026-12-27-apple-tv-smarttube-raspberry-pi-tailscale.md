---
title: "How to install SmartTube on Apple TV with a Raspberry Pi and Tailscale"
date: 2026-12-27 12:00
last_modified_at: 2026-12-31
categories: [raspberry-pi]
summary: "Pair a remote Apple TV, install SmartTube with atvloadly and verify a seven-day signing renewal before you leave the Pi to handle it."
tags: [raspberry-pi, apple-tv, smarttube, tailscale, pihole, docker, tvos]
author: Ayush Kumar Shah
---

This guide takes you from an Apple TV and a Raspberry Pi on the same Tailscale network to a working [SmartTube](https://github.com/Lacrowx/smarttube-tvos) installation. The Pi runs [atvloadly](https://github.com/bitxeno/atvloadly) to sign, install and renew the app. You can close the laptop once you've checked the first manual refresh.

> **Watching YouTube in Chrome on a laptop?** Start with [uBlock Origin Lite](https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh) and reload YouTube. You can skip SmartTube, signing and the Pi entirely. The extension can also help on Disney+ and Hulu, though some ads may still play. It only filters the browser. The steps below cover the Apple TV app.

My Apple TV was in Nepal and my Raspberry Pi was in California. I got stuck twice. The TV showed a PIN that failed, and the expiration date looked identical after a successful refresh. I'll show you what to check at both points.

## Before you start

| Have this ready | Why you need it |
|---|---|
| Apple TV, remote and access to the TV screen | You'll read a pairing PIN from the television. |
| A Pi you can SSH into, with sudo access | It runs Docker and stays online for renewals. |
| A computer with Tailscale, SSH and a browser | You'll open a private tunnel to the dashboard. |
| A dedicated Apple Account with two-factor authentication | This signs SmartTube. Keep your everyday account on the TV. |

**Set up remote access first.** If you haven't connected the Pi and your devices yet, follow [Join the same tailnet](/2026/09/raspberry-pi-pihole-unbound-tailscale/#join-tailnet) in my Raspberry Pi guide. Stop after the ping succeeds. SmartTube works without Pi-hole, Unbound or an exit node.

I used a Mac. On Linux or Windows with OpenSSH installed, run the same `ssh` commands in your terminal. Commands labeled **on the Pi** run inside your SSH session. If you already have atvloadly running, jump to [the dashboard](#dashboard).

## 1. Check the connection from the Pi to the TV

I tested SmartTube 6.2 on tvOS 27.2.1 with atvloadly 0.9.6. My Raspberry Pi 3 Model B runs 64-bit Debian 13 on a 32 GB microSD card. The [SmartTube 6.2 instructions](https://github.com/Lacrowx/smarttube-tvos/tree/v6.2#install) call for tvOS 27 or later.

1. On the Apple TV, check **Settings → General → About**. Install [Tailscale](https://tailscale.com/docs/install/appletv) and join the same tailnet as the Pi. I left the exit node off. Pairing and signing work without one.
2. Find both devices in [Tailscale Machines](https://login.tailscale.com/admin/machines). I use placeholders for their addresses here.
3. Open Terminal on the Mac. I use `pi` as an SSH alias. For example, if your Pi is named `raspberrypi` in MagicDNS and your username is `alex`, use `ssh alex@raspberrypi` wherever I use `ssh pi`.

```bash
ssh pi
```

**On the Pi**, replace `<TV_TS_IP>` with the address from the TV's row. Run the rest of these commands in the same session.

```bash
TV_IP='<TV_TS_IP>'
tailscale status
tailscale ping --c 3 "$TV_IP"
uname -m
free -h
df -h /
docker --version
systemctl is-active docker avahi-daemon
```

I got a direct reply in about 250 ms. That told me the Pi could reach the TV. I still had to find the pairing service and get the TV to trust the Pi.

Look for `pong from` followed by your TV's name or address. If the TV shows as offline, open Tailscale on it, reconnect and check the address again. A missing Docker command is fine at this stage.

## 2. Install atvloadly on the Pi

My Pi reported `aarch64`. Avahi was already active. Docker was missing. On Debian 13 the command-line client is a separate package. Skip packages and services you already have running.

```bash
sudo apt update
sudo apt install -y docker.io docker-cli avahi-daemon
sudo systemctl enable --now docker avahi-daemon
install -d -m 700 "$HOME/atvloadly/data"
```

Pi-hole already had port 80. I mapped the container's port 80 to **127.0.0.1:5533** on the Pi. The [upstream Docker instructions](https://github.com/bitxeno/atvloadly#installation) share the host's D-Bus and Avahi sockets and disable Docker's default seccomp filter. That gives the container significant access to the host. Review the image before running it. I used `latest` and recorded the installed version above because that tag changes.

**Keep the dashboard private.** atvloadly has no dashboard password. Keep it off the public internet. [Docker documents a caveat for versions before 28](https://docs.docker.com/engine/network/port-publishing/) where a host on the same network segment may reach a port published to localhost. My Debian package reported 26.1.5. On a shared network, check your distribution's patches and firewall rules before relying on loopback binding alone.

Run this once on the Pi. The directory mounted at `/data` keeps your pairing and signing state across container restarts.

```bash
sudo docker run -d \
  --name=atvloadly \
  --restart=always \
  --security-opt seccomp:unconfined \
  -p 127.0.0.1:5533:80 \
  -e CHECK_ORIGIN=true \
  -e MCP_ENABLED=false \
  -v "$HOME/atvloadly/data:/data" \
  -v /var/run/dbus:/var/run/dbus \
  -v /var/run/avahi-daemon:/var/run/avahi-daemon \
  bitxeno/atvloadly:latest

sudo docker ps --filter name=atvloadly
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:5533/
```

Look for a running container and HTTP `200`. Give the web server a few seconds to start before retrying the curl command. If the container keeps restarting, check `sudo docker logs --tail 50 atvloadly` locally. Treat the data directory and logs as private.

## 3. Open the dashboard on your Mac
{: #dashboard}

Open a **second Terminal window on the Mac**. Replace the final `pi` with the same SSH destination you used in step 1. If you only need atvloadly, the shorter command is enough.

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:5533:127.0.0.1:5533 pi
```

If you also run Pi-hole, you can open both tunnels with the following command instead. Choose one command to avoid binding the same port twice.

```bash
ssh -N -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:5533:127.0.0.1:5533 \
  -L 127.0.0.1:8088:127.0.0.1:80 pi
```

| Dashboard | What to check |
|---|---|
| [atvloadly](http://127.0.0.1:5533/) · [Add device](http://127.0.0.1:5533/#/add-device) | Pairing, installed apps and expiration dates |
| [Apple Accounts](http://127.0.0.1:5533/#/account) · [Settings](http://127.0.0.1:5533/#/settings) · [Activity](http://127.0.0.1:5533/#/activity) | Signing account, renewal schedule and results |
| [Pi-hole](http://127.0.0.1:8088/admin/) · [Query Log](http://127.0.0.1:8088/admin/queries) | Which clients are making DNS requests |
| [Tailscale Machines](https://login.tailscale.com/admin/machines) · [DNS](https://login.tailscale.com/admin/dns) | Device addresses and the tailnet resolver |

The Tailscale links work independently of the tunnel. The Pi-hole link assumes its web server listens on port 80 on the Pi. Leave the terminal open while using the local links. Press Control-C to close the tunnel when you're done. The services keep running.

**Check:** A quiet terminal is normal. Open the atvloadly link above on the Mac. If SSH reports `Address already in use`, try the link first. An earlier tunnel may still be open. To identify the process listening on that port, run `lsof -nP -iTCP:5533 -sTCP:LISTEN` in another terminal.

## 4. Pair the Apple TV using one request

On the TV, go to **Settings → Remotes and Devices → Remote App and Devices**. Leave that screen open.

1. In atvloadly, choose **Add New Device → Apple TV → Manual IP**. Enter the TV's Tailscale address.
2. Wait for **Pairing port found**. Mine took about 40 seconds. The dashboard showed the TV's name and port 60614. Let it discover the port each time.
3. Click **Start Pairing** once. The PIN appears on the television only after this step.
4. Enter the PIN in the same tab that requested it. Check that the dashboard lists the TV as paired.

### If the PIN never appears or gets rejected

If the dashboard says **Pairing port found**, click **Start Pairing**. If it already says **Enter PIN**, check the TV before clicking anything else. Don't open a second session while the first is waiting.

The first time I typed a PIN into my Mac, the Pi logged two requests seven seconds apart. The failed attempt produced `missing server proof in SRP response`. I closed the extra session, backed out of the TV's pairing screen and reopened it. One fresh request worked. I can't say whether the overlap caused the error, but I would try that before changing any network settings.

## 5. Sign and install SmartTube

I used a dedicated Apple Account for signing. The [atvloadly project](https://github.com/bitxeno/atvloadly#usage) recommends this because its sign-in flow uses the account password and authorizes a virtual MacBook. I left the existing account on the Apple TV alone.

1. In **Apple Accounts → Add Account**, sign in and complete Apple's two-factor prompt. Use the verification code sent to the signing account's trusted device or phone number. Check for **Valid**.
2. Select the paired TV and open **Install App → Source → GitHub**. Enter `Lacrowx/smarttube-tvos` and click **Fetch**.
3. Leave pre-releases off and choose a stable IPA compatible with your tvOS version. I selected **SmartTube-6.2.ipa**, left the app name and bundle identifier blank, and kept **Remove extensions** off.
4. Choose the signing account and click **Install**. Keep the TV awake. Check **Activity** for success and open SmartTube from the TV home screen.

Look for the SmartTube icon on the TV and play a video before connecting a Google account. If the icon is missing, open [Activity](http://127.0.0.1:5533/#/activity) and read the latest installation result before retrying.

## 6. Set up YouTube and SponsorBlock

The Apple Account in step 5 handles signing. To see your existing subscriptions, select **Sign In** inside SmartTube and enter the code at [Google's activation page](https://yt.be/activate). You can also watch signed out. Review the permissions first. This unofficial client requests [broad YouTube access](https://github.com/Lacrowx/smarttube-tvos/blob/v6.2/SmartTubeTV/Sources/SmartTubeTV/Services/Auth/AuthService.swift). You can [review or revoke it later](https://myaccount.google.com/connections).

Open **Settings → SponsorBlock** and enable it. For sponsors, choose **Skip** if you want automatic skipping. For intros and outros, I suggest **Show Skip Button** so you can decide whether to skip each one.

## 7. Verify renewal before closing the laptop

[Apple's free provisioning profiles](https://developer.apple.com/help/account/basics/about-your-developer-account/) last seven days. Open [Settings](http://127.0.0.1:5533/#/settings) and confirm **Auto Refresh App** is on. **Install updates automatically** is a separate choice for new releases. I enabled both and left pre-releases off.

1. Select the TV and find SmartTube under **Installed Apps**. Write down the expiration **time and date**.
2. Keep the TV awake and click **Refresh** once. The app may close during installation.
3. Check for a new success entry in **Activity**, then compare the expiration times and reopen SmartTube.

### What a successful refresh looked like on my Pi

| Check | What I saw |
|---|---|
| Initial expiration | January 3, 2027 at 16:47 UTC |
| After manual refresh | January 3, 2027 at 16:59 UTC |
| Google sign-in | Still signed in after reopening |
| RAM available during a refresh sample | 545 MiB out of 905 MiB |
| Pi-hole during that sample | Answered a DNS query in 3 ms |
| Space available after installation | 21 GiB |

I refreshed twelve minutes after installing, so the expiration moved by twelve minutes. Looking at the date alone, I would have missed it. These samples show how the Pi was doing at one point during renewal. I didn’t measure peak usage.

## 8. Check the first automatic renewal

My scheduler was configured to start trying with one day left. For the January 3 expiration above, I'd check **Activity** on January 2 and again before expiry. A later expiration and a successful scheduled run are the evidence to look for. I verified the manual refresh. The first unattended renewal was still pending when I wrote this.

- **Day to day:** Keep the Pi running and the TV reachable over Tailscale. Close the tunnel with Control-C when you finish managing the dashboard.
- **If the deadline is close:** Wake the TV, repeat the ping from step 1 and run a manual refresh. Check the activity entry for any sign-in prompt or error.
- **Once the devices share a LAN:** Try local discovery and a manual refresh. If discovery fails, repeat pairing with the local address before relying on local renewals.

For a separate experiment using the same Pi, see [how to block ads on Disney+ with Pi-hole and watch Hulu through Disney+](/2026/12/disney-plus-hulu-pihole-apple-tv/).
