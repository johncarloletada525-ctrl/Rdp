# FLIX Cloud PC

FLIX Cloud PC is a Next.js dashboard for temporary Windows development environments. It uses Supabase Auth and Postgres for account and session metadata, and calls cloud-provider APIs only from authenticated server routes. Azure is optional: the website starts without Azure credentials. A provider registry keeps provider-specific operations separate from the dashboard.

## What it does

- Email/password registration and login with Supabase Auth.
- A responsive workspace with environment status, provider-reported CPU/RAM/storage allocation, and expiration timers.
- Azure VM create, start, stop, and delete actions. Azure is provisioned only when its server-side credentials and network access have been verified.
- A provider selection page with live connection status and provider-specific setup information.
- A read-only demo mode, clearly marked as sample content and unable to create or manage cloud resources.
- One active environment per user to limit accidental cloud spend.
- Private-IP RDP guidance for Azure Bastion or an existing private network. No public IP or public RDP firewall rule is created.
- Account profile management and a server-authorized administrator dashboard.
- A scheduled expiry endpoint to remove Azure resources when temporary sessions end.

Azure charges for created VMs and storage are billed to the configured Azure subscription. Stop or delete environments when they are no longer needed. Azure's private networking and Bastion resources may incur separate charges.

## Requirements

- Node.js 22.13+
- A Supabase project
- A Supabase project for sign-in and environment metadata.
- Azure credentials and a private subnet only if you intend to use Azure provisioning.

## Local setup

1. Install packages: `npm install`.
2. Copy `.env.example` to `.env.local` and fill in the Supabase settings below. Azure settings are optional.
3. In Supabase, run all migrations in `supabase/migrations/` in filename order. Migration `202612180003_repair_user_profiles.sql` backfills missing profiles and repairs the signup trigger without overwriting existing profile data or admin flags.
4. Configure Supabase Auth to require email confirmation and allow the local callback URL (`http://localhost:3000/auth/callback?next=/dashboard`).
5. Start the app: `npm run dev`.

### Supabase settings

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` from the Supabase project API settings. Set `SUPABASE_SERVICE_ROLE_KEY` only in the server environment. The service role key bypasses row-level security and must never use a `NEXT_PUBLIC_` prefix.

To grant administrator access, update a trusted user's profile from the Supabase SQL editor:

```sql
update public.profiles
set is_admin = true
where id = (select id from auth.users where email = 'admin@example.com');
```

Only the selected admin's own profile should be changed; the application does not provide a self-service admin role control.

### Azure settings (optional)

Create a service principal with Contributor access scoped to the resource group used by FLIX, then configure:

- `AZURE_TENANT_ID`
- `AZURE_CLIENT_ID`
- `AZURE_CLIENT_SECRET`
- `AZURE_SUBSCRIPTION_ID`
- `AZURE_RESOURCE_GROUP`
- `AZURE_SUBNET_ID` — the full Azure resource ID for the private subnet
- `AZURE_LOCATION` — optional; defaults to `eastus`

The app creates a network interface and a Windows Server 2022 VM in that subnet. It does not create a public IP address or an inbound RDP rule. Set up Azure Bastion (or your own private access route) and the associated network security rules before users try to connect. The VM's Windows username/password are supplied by the user at creation time, passed to Azure over TLS, and not stored or returned by FLIX. They may still be subject to Azure's own provider-side handling.

Use an Azure policy/role scope limited to the FLIX resource group and a dedicated private subnet. Review VM SKU availability and Windows licensing in your region before enabling user provisioning.

### OCI status

The provider interface is designed to accommodate another adapter without dashboard rewrites. OCI is shown as unavailable, and FLIX does not accept OCI credentials or claim OCI connectivity yet. Current OCI Free Tier signup/payment requirements could not be verified from this environment because Oracle's official documentation was unreachable; OCI provisioning is intentionally not implemented until those requirements can be confirmed. Do not rely on OCI for card-free signup or free RDP hosting.

## Deployment to Render

Render runs this as a Node.js web service. In the Render Android app or mobile website, open the service's **Environment** page and add the variables below as secret/server-side values (never add a `NEXT_PUBLIC_` prefix to private credentials). After saving changes, trigger a deploy so the service restarts with them.

Required Supabase variables:

- `NEXT_PUBLIC_SUPABASE_URL` — Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase publishable/anon key.
- `SUPABASE_SERVICE_ROLE_KEY` — Supabase service-role key; keep private.

Azure variables are optional. Add them only if you want to enable Azure:

- `AZURE_TENANT_ID` — Microsoft Entra tenant/directory ID.
- `AZURE_CLIENT_ID` — service principal application/client ID.
- `AZURE_CLIENT_SECRET` — the service principal secret **value** (not its secret ID).
- `AZURE_SUBSCRIPTION_ID` — subscription containing the VM resource group.
- `AZURE_RESOURCE_GROUP` — resource group where FLIX will create VMs and network interfaces.
- `AZURE_SUBNET_ID` — full resource ID of the private subnet, starting with `/subscriptions/...`.
- `AZURE_LOCATION` — optional Azure region; defaults to `eastus`.

Create an Entra app registration and service principal, then grant it **Contributor** on the FLIX resource group and access to the configured subnet. Use a dedicated private subnet and allow network access through Azure Bastion or a trusted VPN; FLIX does not open public RDP. Azure validates the credentials, resource group, and subnet when the dashboard loads, and provisioning errors are shown in the dashboard. Without Azure settings, the website and read-only demo mode still work; real environment creation stays disabled until a provider is connected.

Also set `CRON_SECRET` to a long, randomly generated secret. In Supabase, run all migrations in `supabase/migrations/` in filename order and allow your production callback URL (`https://<your-domain>/auth/callback?next=/dashboard`) in Supabase Auth. Render does not use the included Vercel cron schedule: create a Render Cron Job (or another scheduler) that sends `GET https://<your-domain>/api/cron/expire` with `Authorization: Bearer <CRON_SECRET>` at least every five minutes. Without that scheduler, expired VMs are not automatically deleted.

Set Render's build command to `npm ci && npm run build` and its start command to `npm start`. Restrict access to the Azure resource group, subnet, and Supabase project, and monitor the scheduler, Azure quota, and regional VM capacity.

The expiry endpoint is protected by `CRON_SECRET`, and all account and VM actions require a valid Supabase user session. Set HTTPS in production.

## Development checks

```sh
npm run lint
npm run typecheck
npm run build
```

The GitHub Actions workflow runs only these checks. GitHub-hosted runners are ephemeral CI workers, not persistent cloud PCs.
