# Phase 2 Architecture

## Runtime boundaries

- `apps/api` owns business rules, persistence, authentication, authorization, validation, and the REST contract. `TournamentsModule`, `TeamsModule`, and `BallotsModule` handle setup and balloting workflows.
- `apps/web` owns the responsive admin and public presentation layers and communicates with the API through `NEXT_PUBLIC_API_URL`.
- `packages/shared` contains stable, framework-neutral tournament constants that can be consumed by both applications.

## API structure

The API is a modular NestJS monolith. `AuthModule`, `DatabaseModule`, `HealthModule`, `TournamentsModule`, `TeamsModule`, and `BallotsModule` are active in Phase 2. Fixture and result modules will be added in later phases so each phase can be tested before the next one begins.

## Data integrity

The Prisma schema contains the core first-release entities and database-level uniqueness constraints for competition codes, team numbers, ballot assignments, fixture numbers, and one result per fixture. League standings are intentionally not stored as editable data; they will be calculated from approved results in Phase 5.

## Security foundations

Passwords are hashed with bcrypt, access tokens are JWTs, protected routes use a JWT guard, and role metadata is enforced through a reusable roles guard. API DTOs use global validation with whitelist and unknown-property rejection enabled. Confirmed ballots are locked except for an explicit correction endpoint requiring a reason and audit entry.
