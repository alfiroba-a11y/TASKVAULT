# PayQuarry

PayQuarry member platform with MongoDB-backed accounts, sponsored tasks and videos, referral rewards, daily check-ins, withdrawal scheduling, and HashPay M-Pesa STK prompts.

## Run locally

```sh
npm install
npm start
```

Open `http://localhost:4173` for the sign-up and member experience or `http://localhost:4173/admin` for the private operations panel. Member accounts, videos, withdrawal requests, and HashPay payment records are stored in MongoDB's `task_vault` database.

## Deploy on Coolify

Create an application from this folder/repository with Base Directory set to the directory containing this `README.md` and `package.json`. Select the included `Dockerfile` build pack (or Nixpacks, which is configured by `nixpacks.toml`). Both install the production dependencies, including Mongoose. Expose container port `4173` and attach your HTTPS domain. The server binds to `0.0.0.0` and reads Coolify's `PORT` variable.

Set these values in the Coolify application's Environment Variables, then redeploy:

- `HASHPAY_API_KEY` — private HashPay API key
- `HASHPAY_ACCOUNT_ID` — your HashPay payment channel ID
- `HASHPAY_WEBHOOK_SECRET` — signing secret from HashPay
- `PUBLIC_BASE_URL` — public HTTPS origin, such as `https://payquarry.example.com`
- `MONGO_URI` — your shared MongoDB connection string
- `MONGO_DB_NAME=task_vault` — PayQuarry's dedicated database name on that cluster
- `SESSION_SECRET` — optional long random secret used to sign member/admin sessions and encrypt KYC images. If omitted, PayQuarry generates one and stores it in `DATA_DIR`.
- `DATA_DIR` — persistent writable directory used for the generated session/KYC key when `SESSION_SECRET` is omitted
- `ADMIN_PASSWORD` — strong password for the private `/admin` panel

Set a strong private password for `ADMIN_PASSWORD`. If you set `SESSION_SECRET`, keep it unchanged across redeployments: PayQuarry derives its AES-256-GCM ID-image encryption key from this secret, so rotating it would make existing KYC photos unreadable. If you leave it unset, keep `DATA_DIR` mounted to persistent storage so the generated key and member sessions survive redeployments.

Configure the HashPay webhook at `https://your-domain/webhooks/hashpay`. The app can also send that URL on each STK request. The `/health` endpoint reports MongoDB and payment configuration status. Never put HashPay secrets in browser code or commit them to Git.

The Mongo connection explicitly selects the `task_vault` database (or the value of `MONGO_DB_NAME`) even if the shared connection URL names another default database. PayQuarry's payment records use the `payments` collection inside that dedicated database; other apps using the same Mongo cluster and their own database names remain separate. If MongoDB or the Mongoose driver is unavailable, the web server still launches in degraded mode; payment requests return a clear unavailable response until MongoDB reconnects. `DATA_DIR` stores the generated session/KYC encryption key if `SESSION_SECRET` is not set.

HashPay payment prompts use the HashBack STK endpoint; the API key and account ID stay on the server. The browser's response only says that HashPay accepted the prompt. PayQuarry marks a payment paid only after the signed webhook matches its reference, amount, and account ID. See the [HashPay STK and webhook documentation](https://www.hashback.co.ke/documentation).

## App installation

PayQuarry is a Progressive Web App. The **Download app** button opens the browser's native install prompt when the browser supports it. On iPhone, Safari requires the user to choose **Share → Add to Home Screen**. Browsers do not allow a website to silently install an app or download and run an APK. The service worker caches the app shell for offline dashboard loading; payment APIs still require a connection.

## Prototype limits

Member accounts, referral credits, task completion, video reward claims, and withdrawal requests are stored in MongoDB. New visitors can create a free account with email and password and enter the dashboard immediately. The dashboard prompts them to submit their legal name, both ID sides, and a face liveness scan for one admin-reviewed identity verification. Approval marks the member verified and unlocks earning actions. The hidden `/admin` route requires `ADMIN_PASSWORD`. The app contains 80 sample sponsored tasks; replace them with real advertiser offers and verify completions with the relevant offer provider before paying real rewards. These demo tasks now use a server-side 10-second review timer and a category response; a correct response automatically marks the task complete and credits its reward. This does not verify a conversion with an external advertiser. Video links accept direct HTTPS MP4/WebM files or TikTok post links. Admins choose one category per video; videos appear only in that category. The player records a full-watch reward once per member and locks the video after completion. Optional quiz rewards are available once after all answers are correct. Withdrawals stay locked until 26 February 2027; after that date, admin approval is still required and no automatic payout provider is connected. M-Pesa payment prompts collect funds to your configured merchant channel and do not increase member rewards.

After creating their account, members enter the legal name on their ID and submit front and back ID images plus a face liveness frame. The server compresses images in the browser and encrypts them with AES-256-GCM before MongoDB storage. Only authenticated `/admin` reviewers can fetch and view the images. Accounts remain under review and earning features stay locked until approval; approval adds the one-time $1 KYC reward. Keep `SESSION_SECRET` stable, or keep the `DATA_DIR` volume persistent when using the generated key, to preserve access to encrypted pending documents. On rejection, members can resubmit from the profile.

ID and face photos are encrypted before storage and reviewed together by an admin. Approval is the single identity verification step.

## Deployment recovery

If Coolify logs report `Cannot find package 'mongoose'`, the container is using an older image or the optional MongoDB driver could not install. The current server catches that condition and stays online in degraded mode; Mongo-backed payment requests remain disabled until the driver and database are available. Rebuild from the latest project files with the Base Directory set to the directory containing this `package.json`. The Dockerfile installs `curl` and defines a container health check at `/health` on port `4173`, with a 30-second startup grace period.
