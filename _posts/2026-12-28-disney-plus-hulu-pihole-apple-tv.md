---
title: "How to block ads on Disney+ with Pi-hole and watch Hulu through Disney+"
date: 2026-12-28 00:05
last_modified_at: 2026-12-31
categories: [raspberry-pi]
summary: "Set up one Disney+ deny rule for a single device or your whole network. For eligible Hulu titles, open them inside Disney+ using the same rule."
tags: [raspberry-pi, pihole, disney-plus, hulu, dns, networking, tailscale, apple-tv]
author: Ayush Kumar Shah
---

**For Hulu, the app you open matters.** If your subscription gives you Hulu inside Disney+, open Disney+ and play the Hulu title there. That's where I watched without ads. I still saw ads in the standalone Hulu app.

> **Watching in Chrome on a laptop?** For Hulu, Disney+ and YouTube, try [uBlock Origin Lite](https://chromewebstore.google.com/detail/ublock-origin-lite/ddkjiahejlhfcafbddmgiahcphecmpfh) first. Select **Add to Chrome**, confirm the installation and reload the streaming tab. No Pi-hole or router changes are needed for browser filtering. Some in-stream ads may still play. For native apps, especially on a TV, use the network setup below.

Pi-hole applies the rule wherever it handles DNS. You can include smart TVs, streaming boxes, phones, tablets and computers, or limit it to one device. I verified playback on an Apple TV. Results can vary by app, device, title and region.

## Before you start

- **A working Pi-hole.** If you're starting from scratch, [install Pi-hole on your Raspberry Pi](/2026/09/raspberry-pi-pihole-unbound-tailscale/#part-5--installing-pi-hole), then [point your devices or router at it](/2026/09/raspberry-pi-pihole-unbound-tailscale/#network-dns). Stop once you see client queries in the dashboard. Unbound and Tailscale are optional.
- **Dashboard access.** Open [Pi-hole Admin](http://pi.hole/admin/) from your network. If that name doesn't resolve, substitute your Pi's address, for example `http://192.168.1.218/admin/`. For remote access, see [the SSH shortcut](#remote-dashboard).
- **A title you can play.** Pick an episode where you've seen an ad before. For Hulu, confirm the show is available to your profile inside Disney+. The rule doesn't change your subscription or catalog.

## 1. Confirm the device uses Pi-hole

1. Connect the device to the network that uses Pi-hole. On a phone, use Wi-Fi for this check.
2. In Pi-hole, open **Query Log**. Launch Disney+ on the device and open a title.
3. Refresh the log. Match the recent timestamps and the client name or IP with the device's network settings.

If only the router appears, it may be forwarding DNS for several devices. You can filter that shared traffic together. For individual controls, configure the device to query Pi-hole directly and check again. If you use a Tailscale exit node, [check its DNS setting](#exit-dns) before continuing.

## 2. Choose who gets the rule
{: #group-setup}

Choose **one** of the following setups. The rule itself is identical.

| Scope | What to configure in Pi-hole | Groups to select on the rule |
|---|---|---|
| Whole network | Have the router distribute Pi-hole as DNS. With the standard setup, clients belong to `Default`. | `Default` plus any custom groups whose clients are excluded from Default |
| Selected devices | In **Groups**, create and enable `Streaming`. In **Clients**, add each device to it while keeping its existing memberships. | `Streaming` only |
| One device | Follow the selected-device instructions with just one client. | The new group only |

For example, to include the living room TV and a tablet while leaving a work laptop alone, add the TV and tablet to `Streaming`. Keep `Default` on those **clients** for their existing filters. Deselect `Default` on the new **rule** so it stays limited to the two devices.

Use the addresses shown in the Query Log. If both IPv4 and IPv6 appear for one device, include both in its group. A DHCP reservation helps keep an IPv4 address stable. See [Pi-hole's group examples](https://docs.pi-hole.net/group_management/example/) for more complex setups.

## 3. Add the Disney+ deny rule

1. In **Domains**, choose **RegEx filter**.
2. Paste the expression below exactly as shown. It covers `disneyadvertising.com` and its subdomains.
3. Give it a recognizable comment such as `Disney+ advertising`. Choose the groups from step 2 and click **Add to denied domains**.
4. Find the saved entry. Confirm it is **enabled**, marked **Regex deny**, and assigned to the intended groups.

```text
(^|\.)disneyadvertising\.com$
```

If you prefer the wildcard option, enter `disneyadvertising.com` as a domain and enable **Add domain as wildcard**. Use either method once. An existing equivalent wildcard rule is enough.

## 4. Watch Disney+ and Hulu in the Disney+ app

**Disney+ titles**

1. Fully close Disney+ and reopen it. In a browser, close the playback tab and reopen Disney+.
2. Play the episode from step 1. Watch past the point where you previously saw an ad.
3. Check that playback continues smoothly through the break.

**Hulu titles**

1. Stay in **Disney+** and open the **Hulu** section, or search for the show by name inside Disney+.
2. Select the episode and play it in the Disney+ player. If a device-wide search opens the standalone Hulu app, return to Disney+ and search there instead.
3. Use the same Pi-hole rule. No second Hulu rule is needed for this method.

If the title isn't offered inside Disney+, this method won't cover it. I haven't found a reliable Pi-hole rule for standalone Hulu.

## 5. Verify the result and undo it if needed

Open **Query Log**, filter by the client and search for `disneyadvertising.com`. A blocked entry confirms Pi-hole denied the lookup. Smooth playback through a familiar break is the separate check that matters on screen. Repeat with a second episode because ad placement varies.

To undo the change, open **Domains**, find `Disney+ advertising` and switch it off. Reopen the app and replay the same section. If the problem clears, leave the rule disabled or narrow its group membership.

## Troubleshooting

| Symptom | What to check |
|---|---|
| One device still gets ads | Check its current address, group membership and actual DNS resolver. A mobile connection, VPN or browser using a separate encrypted resolver can bypass the home DNS settings. |
| The domain appears as allowed | Check the saved expression, rule type and groups. Compare the client address with the one you assigned. |
| No new lookups appear | Open another app to generate fresh queries. An existing video connection or cached DNS response can keep the log quiet. |
| Pi-hole blocks the domain but ads play | Check which app opened the title. If the ad and episode share a hostname, DNS can't separate them. Avoid blocking video or manifest hosts. |
| Dialogue jumps, the screen goes black or playback stalls | Disable the rule and replay the scene. [Other viewers reported similar playback glitches](https://www.reddit.com/r/pihole/comments/1srfusq/blocking_ads_on_disney_plus/). |

### Remote dashboard shortcut
{: #remote-dashboard}

If your Pi is elsewhere, use the [Tailscale setup guide](/2026/09/raspberry-pi-pihole-unbound-tailscale/#part-7--tailscale-filtering-that-follows-you). On a computer with SSH access, replace `pi` with your SSH destination. This assumes the Pi-hole web server listens on port 80.

```bash
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:8088:127.0.0.1:80 pi
```

While the tunnel is open, use [Admin](http://127.0.0.1:8088/admin/), [Query Log](http://127.0.0.1:8088/admin/queries), [Groups](http://127.0.0.1:8088/admin/groups), [Clients](http://127.0.0.1:8088/admin/groups-clients) or [Domains](http://127.0.0.1:8088/admin/groups-domains) on that computer. Close the tunnel with Control-C.

### If you already use a Tailscale exit node
{: #exit-dns}

An exit node is optional. [Tailscale normally uses the exit node as the DNS resolver](https://tailscale.com/docs/reference/dns-in-tailscale#nameservers-and-exit-nodes). To keep your Pi-hole nameserver active, open [Tailscale DNS](https://login.tailscale.com/admin/dns), edit the Pi-hole entry and enable **Use with exit node**. Save, reconnect the device and recheck the client in **Query Log**. Record the previous setting first because it also affects other clients using exit nodes.

For the distinction between DNS and routing, see [my exit-node setup](/2026/09/raspberry-pi-pihole-unbound-tailscale/#part-10--exit-nodes-and-subnet-routes).

## What happened on my Apple TV

My Apple TV was in Nepal and the Raspberry Pi was in California. The first time I checked the DNS log I counted **461 queries** from the TV. I thought that settled it. Then I realized I was looking at requests from before I selected the exit node.

### Two different problems

Disney+ worked on my Mac but showed a location error on the TV before I could even start a video. Force-closing the app, restarting the TV and disabling the rule didn't help. Signing out of Disney+ and back in let me play a title. I can't tell what the old session retained. [Disney+ lists VPN use as a possible cause of location errors](https://help.disneyplus.com/article/disneyplus-error-73).

The ads were a separate issue. I had already assigned the Disney+ rule to a group called `AppleTV`. When I enabled **Use with exit node**, reconnected and reopened Disney+, I stopped seeing ads in the episodes I tried. Later queries showed the TV's own Tailscale address. I didn't capture an identical playback session before and after that change, so I can't attribute the result to the checkbox alone.

### Why I watch Hulu inside Disney+

| Where I played the title | What I saw |
|---|---|
| Disney+ | No ads in the episodes I tried after the DNS change |
| Hulu section of Disney+ | No ads with the same rule |
| Standalone Hulu app | Ads continued even with an additional Hulu rule |

At 10:21:51, Pi-hole recorded three blocks in the same second. Here's a condensed extract from the standalone Hulu session.

```text
10:21:51  BLOCK  servedby.flashtalking.com
10:21:51  BLOCK  ad.doubleclick.net
10:21:51  BLOCK  ad-events.flashtalking.com
```

The ad kept playing. Ten distinct hostnames showed blocking decisions in the final capture, and the hostname pattern I'd added specifically for Hulu never appeared. [Another viewer reported the same difference between apps](https://www.reddit.com/r/pihole/comments/1k5zxxf/comment/oul0irc/). That's why I left the extra rule out of the guide.

### How much bandwidth the remote setup had

The Pi's built-in Ethernet negotiated 100 Mbps, full duplex. I checked with `sudo ethtool eth0`. That was the hardware limit I had to work with, whatever speed the upstream connection offered.

| Test | Download | Upload |
|---|---:|---:|
| Pi to Cloudflare, directly | 86.1 Mbps | 86.6 Mbps |
| Mac through the Pi, two Cloudflare transfers each way | 39.0–39.8 Mbps | 12.0–17.0 Mbps |
| Apple TV through the Pi, Ookla Speedtest | 80.5 Mbps | 68.7 Mbps |

The TV reported the expected California network, 246 ms latency, 2 ms jitter and **13% packet loss**. A separate 15-packet ping from the Pi to the TV lost none. That short idle test couldn't rule out loss under load. The Mac and TV used different tests, so I wouldn't treat the difference as a device speed ranking.

The TV exceeded [Disney's 25 Mbps recommendation for 4K](https://help.disneyplus.com/article/disneyplus-recommended-speeds).
