---
title: "Installing SmartTube on Apple TV with Tailscale and a Raspberry Pi in California"
date: 2026-12-27 12:00
last_modified_at: 2026-12-28
categories: [raspberry-pi]
summary: "I paired my Apple TV in Nepal with a Pi in California, recovered from a failed PIN exchange and verified that SmartTube stayed signed in after a remote refresh."
tags: [raspberry-pi, apple-tv, smarttube, tailscale, pihole, docker, tvos]
author: Ayush Kumar Shah
---

The first time I saw a PIN on the TV in Nepal, I typed it into the dashboard on my Mac. Pairing failed. Seven seconds separated two requests in the log on my Raspberry Pi, half a world away in California. I had two pairing sessions open.

That was the hardest part of getting [SmartTube](https://github.com/Lacrowx/smarttube-tvos) running on my Apple TV. The part I'd worried about was whether my old Pi could keep the app signed while still answering DNS queries for my devices.

I already had [Pi-hole, Unbound and Tailscale running on this Pi](/2026/09/raspberry-pi-pihole-unbound-tailscale/). I added [atvloadly](https://github.com/bitxeno/atvloadly) in Docker. The Pi signs and sends the app to the TV. The Apple TV plays videos over its own internet connection. My Mac can go to sleep.

## The dashboards I use

These links point to the computer where you open them. Run the SSH command below on your Mac first. I use `pi` as an SSH alias. Replace it with your own alias or `username@pi-tailscale-address`. If you already have one tunnel running, omit its `-L` line.

```bash
ssh -N -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:5533:127.0.0.1:5533 \
  -L 127.0.0.1:8088:127.0.0.1:80 pi
```

| Where I go | What I check |
|---|---|
| [atvloadly](http://127.0.0.1:5533/) · [Add device](http://127.0.0.1:5533/#/add-device) | Pairing, installed apps and expiration dates |
| [Apple Accounts](http://127.0.0.1:5533/#/account) · [Settings](http://127.0.0.1:5533/#/settings) · [Activity](http://127.0.0.1:5533/#/activity) | Signing account, renewal schedule and results |
| [Pi-hole](http://127.0.0.1:8088/admin/) · [Query Log](http://127.0.0.1:8088/admin/queries) | Which clients are making DNS requests |
| [Tailscale Machines](https://login.tailscale.com/admin/machines) · [DNS](https://login.tailscale.com/admin/dns) | Device addresses and the tailnet resolver |

The Tailscale links work independently of the tunnel. The Pi-hole link assumes its web server listens on port 80 on the Pi. Leave the terminal open while using the local links. Press Control-C to close the tunnel when you're done. The services keep running.

## What I had on each end

I tested SmartTube 6.2 on tvOS 27.2.1 with atvloadly 0.9.6. My Raspberry Pi 3 Model B runs 64-bit Debian 13 on a 32 GB microSD card. The [SmartTube 6.2 instructions](https://github.com/Lacrowx/smarttube-tvos/tree/v6.2#install) call for tvOS 27 or later.

1. On the Apple TV, check **Settings → General → About**. Install [Tailscale](https://tailscale.com/docs/install/appletv) and join the same tailnet as the Pi. I left the exit node off. Pairing and signing work without one.
2. Find both devices in **Tailscale Machines**. I use placeholders for their addresses here.
3. From the Mac, SSH into the Pi. Run the following checks there, replacing the example value with the TV's Tailscale address.

```bash
ssh pi
```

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

## Installing atvloadly alongside Pi-hole

My Pi reported `aarch64`. Avahi was already active. Docker was missing. On Debian 13 the command-line client is a separate package. Skip packages and services you already have running.

```bash
sudo apt update
sudo apt install -y docker.io docker-cli avahi-daemon
sudo systemctl enable --now docker avahi-daemon
install -d -m 700 "$HOME/atvloadly/data"
```

Pi-hole already had port 80. I mapped the container's port 80 to **127.0.0.1:5533** on the Pi. The [upstream Docker instructions](https://github.com/bitxeno/atvloadly#installation) share the host's D-Bus and Avahi sockets and disable Docker's default seccomp filter. That gives the container significant access to the host. Review the image before running it. I used `latest` and recorded the installed version above because that tag changes.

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

I got HTTP 200. If the container keeps restarting, check `sudo docker logs --tail 50 atvloadly` locally. Treat the data directory and logs as private.

**A security detail worth checking:** atvloadly has no dashboard password. Keep it off the public internet. [Docker documents a caveat for versions before 28](https://docs.docker.com/engine/network/port-publishing/) where a host on the same network segment may reach a port published to localhost. My Debian package reported 26.1.5. On a shared network, check your distribution's patches and firewall rules before relying on loopback binding alone.

## One TV, one pairing request

Open the SSH tunnel from the first section in a separate Mac terminal. On the TV go to **Settings → Remotes and Devices → Remote App and Devices**. Leave that screen open.

1. In atvloadly, choose **Add New Device → Apple TV → Manual IP**. Enter the TV's Tailscale address.
2. Wait for **Pairing port found**. Mine took about 40 seconds. The dashboard showed the TV's name and port 60614. Let it discover the port each time.
3. Click **Start Pairing** once. The PIN appears on the television only after this step.
4. Enter the PIN in the same tab that requested it. Check that the dashboard lists the TV as paired.

The first attempt produced `missing server proof in SRP response`. The logs showed overlapping requests, so I closed the extra session, backed out of the TV's pairing screen and reopened it. One fresh request worked. I can't say whether the overlap caused the error, but I would try that before changing any network settings.

## Signing, installing and watching

I used a dedicated Apple Account for signing. The [atvloadly project](https://github.com/bitxeno/atvloadly#usage) recommends this because its sign-in flow uses the account password and authorizes a virtual MacBook. I left the existing account on the Apple TV alone.

1. In **Apple Accounts → Add Account**, sign in and complete Apple's two-factor prompt. Check for **Valid**.
2. Select the paired TV and open **Install App → Source → GitHub**. Enter `Lacrowx/smarttube-tvos` and click **Fetch**.
3. Leave pre-releases off. I selected **SmartTube-6.2.ipa**, left the app name and bundle identifier blank, and kept **Remove extensions** off.
4. Choose the signing account and click **Install**. Keep the TV awake. Check **Activity** for success and open SmartTube from the TV home screen.

I played a video before signing in. Google sign-in is optional. For subscriptions and playlists, use the code the TV displays at [Google's activation page](https://yt.be/activate). Read the permissions first. This is an unofficial client with [broad YouTube access](https://github.com/Lacrowx/smarttube-tvos/blob/v6.2/SmartTubeTV/Sources/SmartTubeTV/Services/Auth/AuthService.swift). You can [review or revoke access](https://myaccount.google.com/connections).

Under **Settings → SponsorBlock**, I'd start with **Skip** for sponsors and **Show Skip Button** for intros and outros. That lets me decide whether the first minute of a particular video is worth watching.

## Testing a renewal before closing the laptop

[Apple's free provisioning profiles](https://developer.apple.com/help/account/basics/about-your-developer-account/) last seven days. **Auto Refresh App** renews the signature. **Install updates automatically** picks up new releases. I checked both settings independently. Both were on, with pre-releases off.

In atvloadly, select the TV, find SmartTube under **Installed Apps**, note its expiration time and click **Refresh**. Wait for a new success entry in **Activity**, then reopen the app on the TV.

| Check | What I saw |
|---|---|
| Initial expiration | January 3, 2027 at 16:47 UTC |
| After manual refresh | January 3, 2027 at 16:59 UTC |
| Google sign-in | Still signed in after reopening |
| RAM available during a refresh sample | 545 MiB out of 905 MiB |
| Pi-hole during that sample | Answered a DNS query in 3 ms |
| Space available after installation | 21 GiB |

I refreshed twelve minutes after installing, so the expiration moved by twelve minutes. Looking at the date alone, I would have missed it. These samples show how the Pi was doing at one point during renewal. I didn’t measure peak usage.

My scheduler was set to start trying with one day left. The first **unattended** renewal was still untested when I wrote this. I'll check Activity and the new expiration before the deadline. While the devices are apart, I keep the Pi running and the TV reachable over Tailscale. Back on the same LAN, I'll test local discovery and a manual refresh before relying on it.

**Next experiment:** [Testing Disney+ and Hulu ad blocking on Apple TV with Pi-hole](/2026/12/disney-plus-hulu-pihole-apple-tv/). The same Pi handled DNS for both apps. Only one of them played Hulu shows without ads in my tests.
