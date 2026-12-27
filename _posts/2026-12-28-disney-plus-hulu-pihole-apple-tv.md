---
title: "Testing Disney+ and Hulu ad blocking on Apple TV with Pi-hole"
date: 2026-12-28 00:05
categories: [raspberry-pi]
summary: "Hulu shows played without ads inside Disney+. The standalone Hulu app still showed them, even as Pi-hole blocked ten domains. Here's what I could verify from the DNS logs."
tags: [raspberry-pi, apple-tv, pihole, tailscale, disney-plus, hulu, dns, networking]
author: Ayush Kumar Shah
---

At 10:21:51, Pi-hole blocked three requests from my Apple TV in the same second. Two went to Flashtalking and one to DoubleClick. The ad kept playing.

That was the last test I ran with the standalone Hulu app. Earlier, I'd watched Hulu content inside Disney+ on the same Apple TV without seeing ads. I wanted to know how much of that difference I could explain from the Raspberry Pi on the other end of the connection.

| What I opened on Apple TV | What I saw during testing |
|---|---|
| Disney+ | Ads stopped appearing after I changed the Tailscale DNS setting |
| Hulu content inside Disney+ | No ads during the episodes I tested |
| Standalone Hulu | Ads continued with both deny rules enabled |

These are observations from one subscription and one Apple TV. I didn't run a controlled comparison of every ad break. An ad-free viewing session alone can't establish which setting made the difference.

## How the Pi became an optional exit node

I had already set up [Pi-hole and Unbound on a Raspberry Pi 3 Model B](/2026/09/raspberry-pi-pihole-unbound-tailscale/) in California. My Apple TV in Nepal could reach it over Tailscale. That's all I needed for [installing SmartTube and refreshing its signature](/2026/12/apple-tv-smarttube-raspberry-pi-tailscale/).

For this experiment I also routed the TV's internet traffic through the Pi. With just Pi-hole, the Pi answers DNS queries while video takes the TV's usual internet connection. With the Pi selected as an exit node, the video travels through California too.

Only offer an exit node on a network where you have permission to forward traffic. An exit node uses that network's bandwidth and public IP. Streaming services can restrict VPN use and regional availability. [Disney+ lists VPN use as one possible cause of a location error](https://help.disneyplus.com/article/disneyplus-error-73).

### Three places to check

I remembered having a switch for this. It had disappeared from the client because I'd previously stopped advertising the Pi as an exit node. IP forwarding was still enabled.

**On the Pi**, I checked forwarding first. Both values were `1`. If either is off, follow [Tailscale's Linux setup instructions](https://tailscale.com/docs/features/exit-nodes/how-to/setup?tab=linux) before proceeding.

```bash
sudo sysctl net.ipv4.ip_forward net.ipv6.conf.all.forwarding
sudo tailscale set --advertise-exit-node
```

**In [Tailscale Machines](https://login.tailscale.com/admin/machines)**, open the Pi's **⋯ → Edit route settings** and check **Use as exit node**. Save if approval is pending. On my Mac, `tailscale exit-node list` showed the Pi. I didn't need to approve any subnet routes.

**On the Apple TV**, open Tailscale and select the Pi under **Exit Node**. The [active connection appears in blue](https://tailscale.com/docs/install/appletv). To switch back, choose **Disable** in the Exit Node section. That leaves Tailscale connected for DNS and SmartTube renewals. To withdraw the option for everyone, run `sudo tailscale set --advertise-exit-node=false` on the Pi.

## What the speed tests showed

The Pi's built-in Ethernet negotiated 100 Mbps, full duplex. I checked with `sudo ethtool eth0`. That was the hardware limit I had to work with, whatever speed the upstream connection offered.

| Test | Download | Upload |
|---|---:|---:|
| Pi to Cloudflare, directly | 86.1 Mbps | 86.6 Mbps |
| Mac through the Pi, two Cloudflare transfers each way | 39.0–39.8 Mbps | 12.0–17.0 Mbps |
| Apple TV through the Pi, Ookla Speedtest | 80.5 Mbps | 68.7 Mbps |

The TV reported the expected California network, 246 ms latency, 2 ms jitter and **13% packet loss**. A separate 15-packet ping from the Pi to the TV lost none. That short idle test couldn't rule out loss under load. The Mac and TV used different tests, so I wouldn't treat the difference as a device speed ranking.

The TV exceeded [Disney's 25 Mbps recommendation for 4K](https://help.disneyplus.com/article/disneyplus-recommended-speeds). The more immediate problem was getting past the launch screen.

## The location error came before the ad test

Disney+ opened on my Mac. On the TV it immediately said the service was unavailable in my region. I force-closed the app, restarted the TV and temporarily disabled the Disney+ deny rule. The error survived all three.

**Signing out of Disney+ and signing back in worked for me.** I can't tell what the old session had retained. I restored the deny rule once playback worked, so I could test ads separately.

## Making sure Pi-hole could identify the TV

On my Mac I opened a local tunnel to the Pi-hole web server. I use `pi` as an SSH alias. If you already have the tunnel from the SmartTube post running on port 8088, skip this command.

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:8088:127.0.0.1:80 pi
```

Open [Pi-hole](http://127.0.0.1:8088/admin/) and its [Query Log](http://127.0.0.1:8088/admin/queries) on the same Mac. Those links point to your own computer. Keep the terminal open while using them.

My first count of the Pi-hole log found **461 queries** from the TV's Tailscale addresses. That told me the TV had used Pi-hole. I still needed to check which client Pi-hole saw after the exit node was selected.

In [Tailscale DNS](https://login.tailscale.com/admin/dns), I edited the existing Pi-hole nameserver. **Use with exit node** was off. I enabled it, kept **Restrict to domain** off and saved. This is a tailnet nameserver setting, so it can affect other devices using exit nodes too.

[Tailscale explains the default behavior](https://tailscale.com/docs/reference/dns-in-tailscale#nameservers-and-exit-nodes). Clients normally use the exit node as their resolver. The checkbox keeps the configured nameserver in use when a client selects an exit node. Even with both services on one Pi, the client address matters because Pi-hole applies rules by group.

I reconnected Tailscale, checked that the Pi was still selected and reopened Disney+. This was the point at which I stopped seeing ads in my Disney+ tests. Later, the Hulu queries showed the TV's own Tailscale IPv4 address in the log. I didn't capture a before-and-after pair of identical queries, so I can't say the checkbox alone fixed it.

## Two rules scoped to the Apple TV

In Pi-hole I created a group called **AppleTV** under [Groups](http://127.0.0.1:8088/admin/groups). Under [Clients](http://127.0.0.1:8088/admin/groups-clients) I assigned the TV's observed Tailscale IPv4 address to both **Default** and **AppleTV**. If your logs also show queries from the TV's Tailscale IPv6 address, include that address in the same groups.

Under [Domains](http://127.0.0.1:8088/admin/groups-domains), I chose **RegEx filter** and added each expression as a separate deny rule. On each rule I selected **AppleTV only**. Keeping Default on the client preserves its usual filtering. Leaving Default off the new rules limits the experiment to the TV. See [Pi-hole's group examples](https://docs.pi-hole.net/group_management/example/).

### First rule — Disney+

```text
(^|\.)disneyadvertising\.com$
```

This matches the base domain and its subdomains. I tried Disney+ and then Hulu titles inside Disney+ before adding the second rule. Both played without visible ads in my tests. If a rule causes black screens or skipped dialogue, disable it, reopen the app and retry the same section.

### Second rule — standalone Hulu

```text
^diproton-ads-[^.]+\.hulu\.com\.akadns\.net$
```

I added this after ads persisted in the standalone app. The hostname contains `hulu.com`, which made it look promising. But the [original poster clarified that the workaround targeted Disney+](https://www.reddit.com/r/pihole/comments/1k5zxxf/comment/nlk6jvx/). An [Apple TV user reported ads before and during playback](https://www.reddit.com/r/pihole/comments/1k5zxxf/comment/nkf9h6p/), and [another commenter described the same difference between the two apps](https://www.reddit.com/r/pihole/comments/1k5zxxf/comment/oul0irc/).

## What the DNS log could actually prove

My first filter searched for names containing Hulu. It missed several third-party hosts. For the last test I watched queries from the TV, then checked blocking decisions around the ad break. Here's a shorter way to reproduce that check in the Pi terminal. Replace the placeholder with the TV's address from Machines.

```bash
TV_IP='<TV_TS_IPV4>'
sudo tail -n 0 -F /var/log/pihole/pihole.log |
  grep --line-buffered -F "from $TV_IP"
```

Start the command before reopening Hulu. Play a different episode, note when the ad starts and keep watching for a minute after the show resumes. Stop with Control-C. Filter the **Query Log** by that client and time to see which requests were blocked. The terminal filter alone shows incoming queries and omits reply lines that lack a client address.

In the final capture, **ten distinct hostnames showed blocking decisions**. These included `video.adsafeprotected.com`, `ad.doubleclick.net` and `servedby.flashtalking.com`. No hostname matching the second regex appeared in either capture. I saw the ad anyway.

A DNS log tells me which names were looked up. It can't show which HTTPS request carried a video segment. A cached lookup or an open connection can also leave no new DNS entry at an ad break. I couldn't establish whether Hulu served the ad and episode from the same host, and I wouldn't block the playback or manifest hosts on that evidence.

**What I kept using:** Hulu inside Disney+ for titles available there. I found no benefit from the second regex in standalone Hulu. I'd leave it out of a fresh setup.
