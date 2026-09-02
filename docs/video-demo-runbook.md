# Kraya challenged-purchase film

This workflow records two isolated, live Kraya branches side by side. Both lanes create the same home-office mission, execute the same bounded agents, persist the same handoffs, record the same customer authority, build the same unauthorized-car-purchase case, and rewrite the same provider-held case file.

- **Left — `main`:** the provider saves a new revision and a fresh internally valid hash.
- **Right — `weilliptic`:** live TCrypt protects the sensitive case fields, Cerebrum holds for the customer’s remedy decision, and a finalized receipt preserves the original commitment so the rewritten case becomes a visible mismatch.

The recording scripts use real browser interactions and assert branch parity, receipt isolation, TCrypt round-trip verification, the Cerebrum customer checkpoint, finalized receipt evidence, and the final tamper verdict before keeping the raw footage.

The edit follows the Apta challenged-decision production model. It prepares the identical commerce workflow in unrecorded browser contexts, then opens the film directly on the customer-publisher dispute. Seven deliberate scenes hold on the customer claim, authority reconstruction, challenged action, conventional custody boundary, protected fields and human remedy, receipt identity, and the final divergence. The application occupies the full frame beneath restrained lane headers; the only editorial statement appears during the closing receipt-verification hold. Earlier Kraya videos remain untouched in their existing output directories.

## Run isolated branches

Use separate worktrees and local D1 state. The conventional process must not receive any Weilliptic variables.

```bash
git worktree add /path/to/kraya-main main

cd /path/to/kraya-main
npm ci
npm run dev -- --host 127.0.0.1 --port 4410

cd /path/to/kraya-weilliptic
npm ci
WEILLIPTIC_ACCOUNT_EXPORT="$(cat /Users/anandr/Downloads/Vistara-Wallets/Manu-EngineeringDirector-Vistara.wc)" \
WEILLIPTIC_SENTINEL_URL=https://sentinel.weilliptic.ai \
WEILLIPTIC_AUDITOR_CONTRACT_ID=aaaaaa4rintgvrrdsjkz4funp535bni4k4oiapl4fdkekimmal5zxmmu6y \
WEILLIPTIC_TCRYPT_CONTRACT_ID=aaaaaayu6vicbqephwgh3or7mflnhj44tl3dzyrot32lt5da7fpsyyach4 \
WEILLIPTIC_CEREBRUM_STEP_AGENT_CONTRACT_ID=aaaaaaz7377747wgv2r3lqgck4fiirr4emlb32mbchh7ls2xs62nhkzxly \
WEILLIPTIC_CEREBRUM_NAMESPACE=kraya-recourse-v3 \
npm run dev -- --host 127.0.0.1 --port 4411
```

The wallet file remains outside Git and its contents must never be printed or recorded.

## Verify, record, narrate, and render

```bash
cd scripts/video
npm ci
npm run preflight
npm run record -- ../../outputs/videos/kraya-challenged-purchase-2026-09-01
cd ../..
DEEPGRAM_API_KEY='set in the current shell only' node scripts/video/synthesize-deepgram-narration.mjs
scripts/video/render-dual-recourse.sh
scripts/video/verify-rendered-video.sh outputs/videos/kraya-challenged-purchase-2026-09-01/Kraya-Challenged-Purchase-Conventional-vs-Weilliptic-HD.mp4
```

The approved narration path uses the same Deepgram `aura-2-jupiter-en` voice as the Apta challenged-decision film. Keep the API key outside Git. The local speech helper remains available only for rough timing checks and is not the master-film voice. Set `CHROME_EXECUTABLE` or `KRAYA_FFMPEG_BIN` to override local media tools. Generated raw recordings, audio, posters, contact sheets, and MP4 files stay under ignored `outputs/videos/`.

## Proof boundary

The film describes only finalized chain evidence as immutable. A receipt establishes a testable commitment, actor identity, sequence, and integrity result; it does not independently prove every source fact, decide liability, or compel a remedy. The Weilliptic proof card exposes the real receipt ticket, subject commitment, block, and batch. TCrypt protects selected inter-agent fields, Cerebrum persists the customer’s remedy decision, and the Auditor records the independent receipt. Platform explanations belong in narration and the restrained video frame; the recorded product UI remains a realistic recourse workbench.
