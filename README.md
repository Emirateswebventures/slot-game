# Slots Room

Version: 1.0.0

## Project Overview

Slots Room is a gaming directory and customer
management platform with an integrated admin
portal and live customer support system.

## Website Features

- Responsive mobile and desktop interface
- Player and agent game links
- Ten configurable games
- Customer registration and login
- Customer account dashboard
- Linked game accounts
- Live customer support
- Unread message notifications
- Social media integration
- Payment method information

## Admin Features

- Secure administrator authentication
- Game management and logo uploads
- Game ordering and visibility controls
- Customer management
- Customer account suspension and deletion
- Game account linking
- Live support inbox
- Message and conversation management
- Important conversation filtering
- Social media configuration
- Support availability controls

## Technology Stack

- Node.js
- Express.js
- PostgreSQL
- HTML, CSS and JavaScript
- Bcrypt password hashing
- PostgreSQL-backed sessions

## Installation Requirements

- Compatible Node.js runtime
- PostgreSQL 17
- npm
- Production domain and HTTPS reverse proxy

## Installation

1. Extract the source-code package.
2. Run npm ci --omit=dev.
3. Create the PostgreSQL database and application role.
4. Configure credentials using .env.example.
5. Install database/production-schema.sql.
6. Apply database/permissions.sql.
7. Run node scripts/initialize-database.js
   against the new empty database.
8. Start the application using node server.js.
9. Configure the HTTPS reverse proxy.

Never use placeholder credentials in production.

## Local Access

Website:
http://127.0.0.1:3000/

Admin portal:
http://127.0.0.1:3000/admin/

## Backup

Run:

bash scripts/backup.sh

Store backups securely and maintain encrypted
off-site copies.

## Security

- Never publicly share the .env file.
- Use strong and unique credentials.
- Keep dependencies updated.
- Restrict database access.
- Enable HTTPS in production.
- Regularly verify backup recovery.

## Testing

Local functional, authentication, database,
backup recovery and performance tests passed.

Performance testing included:

- 1,000 simulated customer records
- 10,010 stored support messages
- 100 concurrent authenticated connections
- 10 independent authenticated sessions
- Concurrent database writes
- Customer conversation isolation

Production capacity depends on hosting resources
and real customer activity.

## Deployment Status

Local website and admin portal: Completed.

Production hosting, domain, HTTPS, scheduled
off-site backups and production verification:
Pending.

Telegram bot: Separate development phase.

Payment processing: Manual and external.

The operator is responsible for applicable
licensing, age restrictions, privacy and
regulatory compliance before public operation.

## Version 1.1.0 — Support Attachments

### Features

- Two-way file sharing between customers and administrators.
- JPG, PNG, WebP and PDF attachments.
- Maximum upload size of 10 MiB per file.
- Image previews and private downloads.
- Persistent attachment history in PostgreSQL.
- Conversation-based attachment access control.
- Automatic attachment removal when messages are deleted.
- ClamAV malware screening.

### Malware Protection

Production installations require a working ClamAV scanner.

Scanner requirements:

- TCP address: 127.0.0.1
- TCP port: 3310
- StreamMaxLength: 20M
- MaxFileSize: 20M
- MaxScanSize: 100M

Never expose the scanner port publicly.

Enable automatic malware definition updates using FreshClam.
Configure 12 update checks per day and NotifyClamd.

For local testing, start ClamAV and FreshClam in separate terminals:

    clamd --foreground

    freshclam --daemon --foreground

Enable local attachment scanning with:

    ATTACHMENT_SCAN_REQUIRED=true

Production mode enforces scanning regardless of this setting.

If the scanner is unavailable, attachment uploads return HTTP 503.
Detected malware is rejected before database storage.

### Upgrading from Version 1.0.0

1. Stop the application.
2. Create and verify a complete database backup.
3. Install the updated application files.
4. Run npm ci.
5. Apply the database migration as the database owner:

    psql -v ON_ERROR_STOP=1 -d slots_room \
      -f database/migrations/001-support-attachments.sql

6. Configure and start ClamAV and FreshClam.
7. Restart the application.
8. Verify existing accounts, conversations and attachment functionality.

The migration assumes the database application role is slots_app.

Fresh installations should use database/production-schema.sql
and the standard database initialization procedure.

### Attachment Storage and Backups

Attachments are stored privately inside PostgreSQL.

Database backups include attachment contents.
Protect backups with restricted access and encryption.

Monitor database growth, disk capacity and backup size.
Define an appropriate attachment retention policy.

### Production Deployment Requirements

- HTTPS and a correctly configured reverse proxy.
- Request body limits compatible with 10 MiB file uploads.
- Secure environment variables and database credentials.
- Automatic startup and monitoring of security services.
- Current malware definitions.
- Regular encrypted backups and recovery testing.
- Applicable licensing, privacy and regulatory compliance.

Malware scanning reduces risk but cannot guarantee that every
uploaded file is safe.

### Verification Limitations

Version 1.1.0 has been tested in a local development environment.

Production capacity, automatic service startup after reboot,
future malware definition downloads and upgrades of populated
production databases require deployment-specific verification.

## Version 1.2.0

### Homepage and UI improvements

- Animated metallic gold fortune wheel.
- Decorative animated slot machine with independent reels.
- Simplified homepage branding.
- Expanded desktop layout.
- Responsive mobile banner.
- Configurable three or four winner cards.
- Automatic USD formatting and winner ranking.
- Golden fireworks with configurable duration.
- Animation pause and resume controls.
- Reduced-motion accessibility support.
- Background-tab animation optimization.

### Homepage administration

The Homepage Management section allows administrators to:

- Enable or disable the fortune wheel.
- Enable or disable the slot machine.
- Enable or disable the winners section.
- Customize the winner heading.
- Select three or four winner cards.
- Manage winner display names and amounts.
- Enable or disable fireworks.
- Set fireworks duration between 1 and 10 seconds.

Only verified winnings and authorized display names
should be published.

### Database compatibility

No additional database tables are required.

Homepage configuration is stored in the existing
settings table.

Fresh installations include default homepage settings.
The winners section is disabled by default.

Existing database records remain compatible.
Back up the database before upgrading.

### Local verification

- Desktop and mobile browser testing completed.
- Homepage administration controls tested.
- Existing website regression tests completed.
- Fresh database initialization tested.
- JavaScript syntax checks completed.
- Dependency audit reported zero vulnerabilities.

### Deployment limitations

Production hosting, HTTPS configuration, production
load testing and regulatory compliance remain subject
to verification before public launch.
