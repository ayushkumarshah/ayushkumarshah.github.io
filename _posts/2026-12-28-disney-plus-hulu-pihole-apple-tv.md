---
title: "How to test Disney+ and Hulu ad blocking on Apple TV with Pi-hole"
date: 2026-12-28 00:05
categories: [raspberry-pi]
summary: "Limit a DNS rule to one Apple TV, check the query log and compare Hulu playback inside Disney+ with the standalone app."
tags: [raspberry-pi, apple-tv, pihole, tailscale, disney-plus, hulu, dns, networking]
author: Ayush Kumar Shah
---

Use this guide to answer two questions. Does Pi-hole see your Apple TV as a separate client? And when Pi-hole blocks a domain, does anything actually change on screen?

At 10:21:51, Pi-hole blocked three requests from my Apple TV in the same second. Two went to Flashtalking and one to DoubleClick. The ad kept playing.

That was the last test I ran with the standalone Hulu app. Earlier, I'd watched Hulu content inside Disney+ on the same Apple TV without seeing ads. I wanted to know how much of that difference I could explain from the Raspberry Pi on the other end of the connection.

| What I opened on Apple TV | What I saw during testing |
|---|---|
| Disney+ | Ads stopped appearing after I changed the Tailscale DNS setting |
| Hulu content inside Disney+ | No ads during the episodes I tested |
| Standalone Hulu | Ads continued with both deny rules enabled |

These are observations from one subscription and one Apple TV. I didn't run a controlled comparison of every ad break. An ad-free viewing session alone can't establish which setting made the difference.

## 1. Pick a test episode before changing DNS

Start with a working Pi-hole, access to its admin dashboard and a subscription that lets you play the title. I used [Pi-hole and Unbound on a Raspberry Pi 3 Model B](/2026/09/raspberry-pi-pihole-unbound-tailscale/) in California with an Apple TV in Nepal. You can also run this test on a single home network.

1. Choose an episode where you've actually seen a pre-roll or mid-roll ad. Write down the episode, app and approximate time of the break.
2. Play it with the experimental rules disabled. If you have Hulu inside Disney+, check whether the same episode is available in the standalone app.
3. Keep the network and account the same across runs. Change one rule at a time. If the original run had no ad, choose a different episode before drawing conclusions.

### If Disney+ fails before you can play anything

Disney+ opened on my Mac. On the TV it immediately said the service was unavailable in my region. I force-closed the app, restarted the TV and temporarily disabled the Disney+ deny rule. The error survived all three.

**Signing out of Disney+ and signing back in worked for me.** I can't tell what the old session had retained. I restored the deny rule once playback worked, so I could test ads separately.

Resolve launch errors before you evaluate a DNS rule. [Disney+ lists VPN use as one possible cause of location errors](https://help.disneyplus.com/article/disneyplus-error-73). Signing back in doesn't guarantee access to a service in a particular region.

## 2. Find the TV in the Pi-hole Query Log

If you already have a Pi-hole dashboard bookmark, use it. Otherwise, open a terminal on the Mac. Replace `pi` with your SSH destination, for example `alex@raspberrypi`. This command assumes the Pi-hole web server listens on port 80. Skip it if you already opened port 8088 in the [SmartTube guide](/2026/12/apple-tv-smarttube-raspberry-pi-tailscale/).

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:8088:127.0.0.1:80 pi
```

Open [Pi-hole](http://127.0.0.1:8088/admin/) and its [Query Log](http://127.0.0.1:8088/admin/queries) on the same Mac. Those links point to your own computer. Keep the terminal open while using them.

1. Find the TV's address under its network settings for a local test, or in [Tailscale Machines](https://login.tailscale.com/admin/machines) for a remote test.
2. Open the **Query Log**, launch a streaming app on the TV and refresh the log. Inspect the client column and filter by the TV's address or client name.
3. Check for new timestamps. If the router or Pi is the only client shown, pause before assigning a rule. A rule applied to that shared client could affect other devices.

I counted 461 queries from the TV's Tailscale addresses. That proved the TV had used Pi-hole at some point. It didn't tell me how DNS was being routed during the next playback test.

## 3. Check DNS if you use a Tailscale exit node

If the TV already appears as its own client on your home network, skip to [the group setup](#group-setup). An exit node is optional. Only enable one on a network where you have permission to route traffic.

With the exit node off, I could still use Pi-hole for DNS and refresh SmartTube remotely. With the Pi selected as the exit node, video also traveled through California. I measured that connection separately below.

### If the Pi is missing from the exit-node list

I remembered having a switch for this. The Pi had stopped advertising itself as an exit node even though forwarding was still enabled.

**On the Pi**, I checked forwarding first. Both values were `1`. If either is off, follow [Tailscale's Linux setup instructions](https://tailscale.com/docs/features/exit-nodes/how-to/setup?tab=linux) before proceeding.

```bash
sudo sysctl net.ipv4.ip_forward net.ipv6.conf.all.forwarding
```

Once both values are `1`, advertise the Pi as an available exit node. Other devices can then choose whether to use it after approval.

```bash
sudo tailscale set --advertise-exit-node
```

**In [Tailscale Machines](https://login.tailscale.com/admin/machines)**, open the Pi's **⋯ → Edit route settings** and check **Use as exit node**. Save if approval is pending. On my Mac, `tailscale exit-node list` showed the Pi. I didn't need to approve any subnet routes.

**On the Apple TV**, open Tailscale and select the Pi under **Exit Node**. The [active connection appears in blue](https://tailscale.com/docs/install/appletv). To switch back, choose **Disable** in the Exit Node section. That leaves Tailscale connected for DNS and SmartTube renewals. To withdraw the option for everyone, run `sudo tailscale set --advertise-exit-node=false` on the Pi.

### Check the nameserver setting

[Tailscale uses the exit node as the default resolver](https://tailscale.com/docs/reference/dns-in-tailscale#nameservers-and-exit-nodes). Before changing the setting, record its current value. Editing a tailnet nameserver can affect other devices that use exit nodes.

1. In [Tailscale DNS](https://login.tailscale.com/admin/dns), edit your existing Pi-hole nameserver. Verify that the address belongs to the Pi.
2. Enable **Use with exit node** and save. My Pi-hole was already the global resolver, so I kept **Restrict to domain** off. Preserve any intentional split DNS configuration.
3. Reconnect Tailscale on the TV, check the selected exit node and repeat the Query Log test. Keep this network configuration fixed while comparing rules.

I'd already enabled the Disney+ rule when I discovered that checkbox was off. After I enabled it and reopened Disney+, I stopped seeing ads in my tests. Later Hulu queries appeared under the TV's own Tailscale IPv4 address. I didn't capture identical queries before and after, so the checkbox's precise effect remains unconfirmed.

## 4. Limit the experiment to the Apple TV
{: #group-setup}

In the [Pi-hole dashboard](http://127.0.0.1:8088/admin/), make these changes before adding any rules. The links below assume the tunnel from step 2 is open.

| Where | What to do | My example |
|---|---|---|
| [Groups](http://127.0.0.1:8088/admin/groups) | Create and enable a group for the TV. | `AppleTV` |
| [Clients](http://127.0.0.1:8088/admin/groups-clients) | Add the address you saw in the log. Preserve existing memberships and add the new group. | `Default` and `AppleTV` |
| [Domains](http://127.0.0.1:8088/admin/groups-domains) | For each experimental rule, select only the new group before saving. | `AppleTV` only |

If queries come from both IPv4 and IPv6 addresses, include both clients. On a home LAN, a DHCP reservation can help keep the TV's IPv4 address stable.

**Check:** Reopen the group selector after saving. If **Default** is selected on the new rule, other clients in Default can receive it too. Leave the TV's original client memberships intact. [Pi-hole's group examples](https://docs.pi-hole.net/group_management/example/) illustrate the difference.

## 5. Test Disney+ first

Under **Domains → RegEx filter**, paste the following expression, choose **AppleTV** only and add it as a **deny** rule. It matches the base domain and its subdomains.

```text
(^|\.)disneyadvertising\.com$
```

1. Force-close Disney+, reopen it and play the original episode. Watch through the same break.
2. In the Query Log, filter by the TV and look for `disneyadvertising.com` or one of its subdomains. Record whether Pi-hole blocked the request and what you saw on screen.
3. If your subscription includes Hulu titles inside Disney+, repeat there before opening standalone Hulu.
4. Disable the rule, reopen the app and repeat. If ads return, try once more with the rule enabled. Ad inventory can vary, so compare more than one episode.

**Stop if playback suffers.** If you see a black screen, missing dialogue or jumps around ad breaks, disable the rule and replay that section. [Other Pi-hole users reported playback glitches](https://www.reddit.com/r/pihole/comments/1srfusq/blocking_ads_on_disney_plus/).

## 6. Compare standalone Hulu before adding another rule

Keep the first rule in the same state for both apps. Play the same episode where possible and check the log for hosts beginning with `diproton-ads-`. If none appear, skip this second rule. I tried it and saw no benefit.

```text
^diproton-ads-[^.]+\.hulu\.com\.akadns\.net$
```

If you see a matching hostname, test the expression as a separate **AppleTV-only regex deny** entry. For example, `diproton-ads-example.hulu.com.akadns.net` would match. A playback host like `play-dual.hulu.com` would not. Compare standalone playback with this second rule disabled and enabled.

The hostname contains `hulu.com`, which made it look promising. But the [original poster clarified that the workaround targeted Disney+](https://www.reddit.com/r/pihole/comments/1k5zxxf/comment/nlk6jvx/). An [Apple TV user reported ads before and during playback](https://www.reddit.com/r/pihole/comments/1k5zxxf/comment/nkf9h6p/), and [another commenter described the same difference between the two apps](https://www.reddit.com/r/pihole/comments/1k5zxxf/comment/oul0irc/).

## 7. Compare the log with the ad break

My first filter searched for names containing Hulu. It missed several third-party hosts. To capture new queries from one TV, replace the placeholder with its address and run this on the Pi. Use the address you observed in step 2.

```bash
TV_IP='<TV_TS_IPV4>'
sudo tail -n 0 -F /var/log/pihole/pihole.log |
  grep --line-buffered -F "from $TV_IP"
```

Start the command before reopening Hulu. Play a different episode, note when the ad starts and keep watching for a minute after the show resumes. Stop with Control-C. Filter the **Query Log** by that client and time to see which requests were blocked. The terminal filter alone shows incoming queries and omits reply lines that lack a client address.

### A real example from my final test

Here are three entries from the same second, condensed to show the result and hostname. The `BLOCK` labels are from my diagnostic script. The command above shows requests, so use the web dashboard to check the corresponding decisions.

```text
10:21:51  BLOCK  servedby.flashtalking.com
10:21:51  BLOCK  ad.doubleclick.net
10:21:51  BLOCK  ad-events.flashtalking.com
```

In the final capture, **ten distinct hostnames showed blocking decisions**. These included `video.adsafeprotected.com`, `ad.doubleclick.net` and `servedby.flashtalking.com`. No hostname matching the second regex appeared in either capture. I saw the ad anyway.

A DNS log tells me which names were looked up. It can't show which HTTPS request carried a video segment. A cached lookup or an open connection can also leave no new DNS entry at an ad break. I couldn't establish whether Hulu served the ad and episode from the same host, and I wouldn't block the playback or manifest hosts on that evidence.

| If you see this | What to try next |
|---|---|
| The TV is missing from the log | Open another app to generate fresh queries. Check the current client address and DNS path. |
| The hostname appears as allowed | Verify the exact spelling, rule status and group membership for the address that made the request. |
| Requests are blocked and the ad still plays | Leave playback hosts alone. Disable any experimental rule that adds no benefit. |
| No new query appears during an ad | Start logging before launching the app. DNS caching and existing connections can make a break look quiet. |

## Optional check for remote streaming performance

If playback buffers even with both rules disabled, test the network separately. Run Speedtest on the Apple TV itself. Compare the reported network with the one you expect, and repeat the test during the hours you usually stream.

The Pi's built-in Ethernet negotiated 100 Mbps, full duplex. I checked with `sudo ethtool eth0`. That was the hardware limit I had to work with, whatever speed the upstream connection offered.

| Test | Download | Upload |
|---|---:|---:|
| Pi to Cloudflare, directly | 86.1 Mbps | 86.6 Mbps |
| Mac through the Pi, two Cloudflare transfers each way | 39.0–39.8 Mbps | 12.0–17.0 Mbps |
| Apple TV through the Pi, Ookla Speedtest | 80.5 Mbps | 68.7 Mbps |

The TV reported the expected California network, 246 ms latency, 2 ms jitter and **13% packet loss**. A separate 15-packet ping from the Pi to the TV lost none. That short idle test couldn't rule out loss under load. The Mac and TV used different tests, so I wouldn't treat the difference as a device speed ranking.

The TV exceeded [Disney's 25 Mbps recommendation for 4K](https://help.disneyplus.com/article/disneyplus-recommended-speeds).

## 8. Keep only the changes that help

I watch Hulu inside Disney+ for titles available there. I'd leave the second regex out of a fresh setup. To undo the experiment, disable the test entries under **Domains**, reopen the app and confirm that normal playback returns. If you changed the tailnet nameserver setting solely for this test, restore its previous value. You can turn off the TV's exit node independently and close the SSH tunnel with Control-C.
