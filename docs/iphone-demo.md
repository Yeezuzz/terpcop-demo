# TerpCop iPhone rehearsal

The native camera handoff requires a physical iPhone. Laptop browser resizing verifies the layout and file input behavior. Safari chooses whether to open the rear camera directly or show a native choice.

## Connect Windows and iPhone

Use your private router or Personal Hotspot and keep internet access on both devices for hosted Supabase. On the iPhone, open Safari. On Windows, confirm the connection is your trusted Wi-Fi or hotspot. If that connection is marked Public, use **Settings → Network & internet → Wi-Fi → your trusted network → Private network**. Use the laptop fallback on eduroam or on another shared network.

Use the [hosted environment files](hosted-demo.md) already configured on the laptop. FastAPI keeps the hosted database connection, Storage secret, and Gemini key. Safari uses the existing publishable Auth key.

In the first PowerShell terminal, use the running FastAPI if port 8000 already reports HTTP 200. Otherwise run:

```powershell
Set-Location C:\Users\nihal\.codex\worktrees\terpcop-live-demo\terpcop-demo\backend
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

In another PowerShell terminal, run the following and open the printed **Safari** URL. Port 5176 is separate from the laptop previews.

```powershell
Set-Location C:\Users\nihal\.codex\worktrees\terpcop-live-demo\terpcop-demo\frontend
$demoNetwork = Get-NetConnectionProfile -InterfaceAlias 'Wi-Fi'
if ($demoNetwork.NetworkCategory -ne 'Private') { throw 'Connect to your trusted private demo network first.' }
$demoIPs = @(Get-NetIPAddress -InterfaceIndex $demoNetwork.InterfaceIndex -AddressFamily IPv4 |
  Where-Object { $_.AddressState -eq 'Preferred' -and $_.IPAddress -notlike '169.254.*' })
if ($demoIPs.Count -ne 1) { throw 'Expected one preferred IPv4 address for demo Wi-Fi.' }
$demoIP = $demoIPs[0].IPAddress
Write-Host "Safari: http://${demoIP}:5176/sell"
Write-Host "Phone preflight: http://${demoIP}:5176/api/db/ping"
bun run dev --host $demoIP --port 5176 --strictPort --bypass-lock
```

If your wireless adapter has a different name, find it with `Get-NetConnectionProfile` and replace `Wi-Fi` in the command. If Safari times out, first open the printed preflight URL from Windows, then try it from Safari. Check that both devices are still on the same trusted network. If Windows prompts about Node.js firewall access for this rehearsal, allow it on Private networks only. Switch to the laptop if the phone still cannot reach Vite. Stop the LAN preview with Ctrl+C when the rehearsal ends.

## Five-minute run

1. **0:00–0:35** Show the Home banner, search, and the populated catalog on the laptop.
2. **0:35–2:00** In Safari, sign in as the approved seller. Tap **Take photo**, use the rear camera, and accept the preview. If Safari offers a picker, select its camera option. Cancel once during rehearsal and confirm existing photos and form edits remain. **Choose photos** opens the gallery or file picker.
3. **2:00–3:40** Generate the draft with the configured Free-tier Gemini model, then review the details. If the service stalls or fails, select **Enter details myself**, keep the cover and set the price manually. Use a title such as `REHEARSAL ONLY - Owala FreeSip iPhone` and start the description with “TerpCop hackathon demo listing. You can try the transaction flow, but no real sale, payment, or meetup will take place.” Use a fixed price and a demo-only pickup note. Publish once and note the listing ID from **View listing**.
4. **3:40–5:00** Open Home in the separate buyer session on the laptop. Search for the exact rehearsal title, open the detail page, and refresh. Confirm the same cover photo appears in both places. Report the listing ID and whether Gemini or manual entry was used.

If the connection fails, use the laptop with **Choose photos** and the offline Owala photo at `.tools/photo-to-listing-inputs/owala.png` in this checkout. For a quick read-only walkthrough, open existing sample **#11** to show its two hosted photos. If switching to mock mode, announce “This is the mock fallback.”
