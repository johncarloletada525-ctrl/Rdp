# FLIX Cloud PC

FLIX Cloud PC is a Next.js dashboard for creating temporary Windows development VMs in a customer's Azure private network. It uses Supabase Auth and Postgres for account and session metadata, and calls Azure Resource Manager only from authenticated server routes. It does not use GitHub Actions as a VM host.

## What it does

- Email/password registration and login with Supabase Auth.
- A responsive workspace with environment status, provider-reported CPU/RAM/storage allocation, and expiration timers.
- Azure VM create, start, stop, and delete actions. Environment status is refreshed from Azure rather than simulated.
- One active environment per user to limit accidental cloud spend.
- Private-IP RDP guidance for Azure Bastion or an existing private network. No public IP or public RDP firewall rule is created.
- Account profile management and a server-authorized administrator dashboard.
- A scheduled expiry endpoint to remove Azure resources when temporary sessions end.

Azure charges for created VMs and storage are billed to the configured Azure subscription. Stop or delete environments when they are no longer needed. Azure's private networking and Bastion resources may incur separate charges.

## Requirements

- Node.js 22.13+
- A Supabase project
- An Azure subscription and service principal
- An Azure virtual network with a private subnet. Configure that subnet so authorized users can reach the VM using Azure Bastion or a trusted VPN; do not expose RDP to the public internet.

## Local setup

1. Install packages: `npm install`.
2. Copy `.env.example` to `.env.local` and fill in the Supabase and Azure settings below.
3. In Supabase, run the SQL in `supabase/migrations/202612180001_init.sql`.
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

### Azure settings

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

## Deployment

Deploy to Vercel or another Node.js-capable Next.js host:

1. Add all required Supabase and Azure environment variables to the host's server environment. Add `CRON_SECRET` as a long random value.
2. Apply the Supabase migration and allow the production callback URL (`https://<your-domain>/auth/callback?next=/dashboard`) in Supabase Auth.
3. Deploy the application. The included `vercel.json` calls `/api/cron/expire` every five minutes; Vercel plans have different cron availability. For another host, configure a scheduler to send `GET /api/cron/expire` with `Authorization: Bearer <CRON_SECRET>` at least every five minutes.
4. Restrict access to the Azure resource group, subnet, and Supabase project. Monitor the scheduler and Azure quota/usage. If the scheduler is unavailable, expired VMs will not be automatically removed.

The expiry endpoint is protected by `CRON_SECRET`, and all account and VM actions require a valid Supabase user session. Set HTTPS in production.

## Development checks

```sh
npm run lint
npm run typecheck
npm run build
```

The GitHub Actions workflow runs only these checks. GitHub-hosted runners are ephemeral CI workers, not persistent cloud PCs.
