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
