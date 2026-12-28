# Otwetiri Football Tournament Software
## Software Development Blueprint — Version 1.0

## 1. Project Overview

Build a web-based tournament management system for the Otwetiri Football Tournament.

The software will help the Organising Committee manage official fixtures, match schedules, match results, league tables, tournament reports, and public tournament information.

The tournament has two independent competitions:

1. **Junior Competition**
2. **Senior Competition**

Each competition has four participating teams representing the participating suburbs of Otwetiri.

The system must allow authorised tournament officials to manage the tournament from an administrative dashboard while the general public can access published fixtures, results, league tables, and other tournament information through a public-facing website.

The system must be responsive and work properly on desktop computers, tablets, and mobile phones.

## 2. Initial Development Scope

The first release must contain only these four main modules:

### Module C: Fixtures and Match Scheduling
- Team management (basic tournament team records only).
- Separate Junior and Senior ballots.
- Automatic fixture generation based on the approved ballot results.
- Fixture scheduling.
- Match dates, kick-off times, and venues.
- Fixture editing and rescheduling.
- Fixture publication.

### Module D: Match Results
- Match result entry.
- Full-time scores.
- Referee and assistant referee details.
- Result submission and approval.
- Result correction and revision history.

### Module E: Automated League Tables
- Separate Junior and Senior league tables.
- Automatic calculation of team statistics.
- Automatic ranking.
- Tournament tie-breaking rules.
- Automatic recalculation when an approved result changes.

### Module F: Reports and Public Display
- Public tournament website.
- Fixtures and match schedules.
- Match results.
- Junior and Senior league tables.
- Tournament statistics.
- PDF and Excel exports.
- Printable reports.

**Important:** Do not build player registration, player profiles, transfers, attendance, ticketing, payments, disciplinary management, or unrelated football management features in this first release.

---

# 3. Tournament Structure and Rules

The software must follow these tournament rules.

## 3.1 Competitions

There are two independent competitions:

- Junior
- Senior

Each competition has four participating teams.

The Junior and Senior competitions must operate independently. For example, the Junior ballot must not determine the Senior ballot, and Junior results must not affect the Senior league table.

## 3.2 Teams

The system must support four teams in each competition.

For the first release, team records should contain only the information necessary to operate the tournament:

- Team name.
- Representing suburb.
- Competition (Junior or Senior).
- Assigned team number.
- Team status.

This is not a full team or player registration module. The purpose is to identify the four participating teams and manage their fixtures and results.

## 3.3 Balloting System

Suburb officials will conduct the ballot before the fixtures are generated.

The ballot must work as follows:

1. The four participating team officials take part in the ballot.
2. Each official draws a number from 1 to 4.
3. The number drawn determines the team's official team number.
4. The system records the result of the ballot.
5. The fixture generator uses the assigned numbers to generate the official fixtures.

There must be separate ballots for the Junior and Senior competitions.

For example, a suburb may draw Team 1 in the Junior ballot but Team 3 in the Senior ballot. The system must allow this.

### Ballot requirements

- Only authorised administrators can record or manage ballot results.
- Each team can receive only one ballot number in a competition.
- Each ballot number can be assigned to only one team in a competition.
- The available numbers are 1, 2, 3, and 4.
- Record the ballot date and the administrator who recorded it.
- Once the ballot is confirmed, it should be locked against ordinary editing.
- Any authorised administrator changing a confirmed ballot must provide a reason.
- All changes must be recorded in the audit log.

## 3.4 Official Fixture Arrangement

Each competition uses a single round-robin format.

Every team plays the other three teams once.

There are six matches in each competition.

The fixture order must be exactly as follows:

| Match | Home Team | Away Team |
|---|---|---|
| 1st Match | Team 1 | Team 2 |
| 2nd Match | Team 3 | Team 4 |
| 3rd Match | Team 1 | Team 3 |
| 4th Match | Team 2 | Team 4 |
| 5th Match | Team 1 | Team 4 |
| 6th Match | Team 2 | Team 3 |

Generate this sequence independently for the Junior and Senior competitions.

**Important fixture instructions:**

- Display fixture labels as 1st Match, 2nd Match, 3rd Match, and so on.
- Do not use round-based labels such as Round 1 or Round 2.
- Use Team 1, Team 2, Team 3, and Team 4 as the fixture identifiers, not Suburb 1, Suburb 2, etc.
- The actual team name and representing suburb must also be displayed where appropriate.
- Do not generate fixtures until all four teams have valid ballot assignments.
- Prevent duplicate fixtures and prevent a team from playing itself.

## 3.5 Match Scheduling

After fixture generation, authorised administrators must be able to assign:

- Match date.
- Kick-off time.
- Match venue.
- Match status.

Administrators must be able to edit or reschedule fixtures.

Every change to an already published fixture must be recorded in the audit log.

Possible fixture statuses:

- Scheduled
- In Progress
- Awaiting Result
- Completed
- Postponed
- Cancelled

The system must distinguish between a fixture's scheduling status and the approval status of its result.

---

# 4. Module D: Match Results

## 4.1 Match Result Entry

An authorised Result Recorder or Administrator must be able to open a fixture and enter its official match result.

The result form must contain:

| Field | Description |
|---|---|
| Match | Official match number |
| Home Team | Automatically obtained from the fixture |
| Away Team | Automatically obtained from the fixture |
| Home Goals | Full-time goals scored by the home team |
| Away Goals | Full-time goals scored by the away team |
| Referee | Name of the match referee |
| Assistant Referee(s) | Name or names of assistant referees |
| Remarks | Optional match notes |

**Do not include half-time scores. The tournament result recording system uses full-time scores only.**

The home and away teams must come directly from the fixture. Result Recorders must not be allowed to change the teams from the result form.

Goals must be non-negative whole numbers.

## 4.2 Result Submission and Approval

Use the following workflow:

1. A Result Recorder enters the match result.
2. The Result Recorder submits the result.
3. The result becomes pending approval.
4. An authorised Administrator reviews the submitted result.
5. The Administrator approves or rejects it.
6. Only an approved result becomes an official tournament result.
7. Only approved results are used in the official league table.

A rejected result must include a reason and should be returned for correction and resubmission.

Any authorised Administrator with the appropriate permission may approve results. Approval must not be restricted to only the Chairman.

## 4.3 Result Statuses

Use these result statuses:

- Not Submitted
- Submitted
- Approved
- Rejected

Keep result approval status separate from fixture status.

## 4.4 Result Corrections

Approved results must not be silently overwritten.

If an approved result needs correction:

1. An authorised Administrator opens the result.
2. The Administrator enters the corrected score or information.
3. A reason for the correction is required.
4. The system records the previous value and the corrected value.
5. The system records who made the correction and when.
6. The affected league table is recalculated automatically.

Maintain a complete history of result submissions, approvals, rejections, and corrections.

## 4.5 Result Integrity

- One official result record per fixture.
- A fixture cannot have an approved result without a valid submitted result.
- Only authorised users can approve or correct results.
- A result must not affect the league table until approved.
- A rejected or pending result must not affect the league table.
- Changes to approved results must trigger league table recalculation.
- Result approval and the resulting standings update must be handled consistently, preferably within a database transaction.

---

# 5. Module E: Automated League Tables

## 5.1 Separate League Tables

The system must automatically generate:

1. Junior League Table
2. Senior League Table

Each competition must have its own independent table.

Only approved match results can contribute to the league table.

The tables must not be manually editable.

## 5.2 League Table Columns

Display the following columns:

| Column | Meaning |
|---|---|
| Pos | Team position |
| Team | Team name |
| P | Matches played |
| W | Matches won |
| D | Matches drawn |
| L | Matches lost |
| GF | Goals for |
| GA | Goals against |
| GD | Goal difference |
| Pts | Points |

## 5.3 Automatic Calculations

Use the following football scoring system:

- Win = 3 points.
- Draw = 1 point.
- Loss = 0 points.

Calculations:

- Played = Wins + Draws + Losses.
- Goal Difference = Goals For − Goals Against.
- Points = (Wins × 3) + Draws.

For every approved result:

- Update both participating teams' statistics.
- Add the goals scored to each team's GF.
- Add the goals conceded to each team's GA.
- Update wins, draws, losses, and points accordingly.

Unapproved results must never affect these calculations.

## 5.4 Official Tie-Breaking Rules

Rank teams using this exact order:

1. Total points.
2. Goal difference.
3. Head-to-head record.
4. Goals scored.
5. If teams remain tied, refer the matter to the Organising Committee for a final decision.

Do not introduce additional tie-breakers without approval.

Do not automatically arrange penalty shootouts or draws to resolve a league-table tie.

Where the system cannot determine the ranking automatically after applying the agreed criteria, flag the affected teams as requiring an Organising Committee decision.

The system should make the tie clear to administrators rather than silently assigning an arbitrary position.

## 5.5 League Table Updates

League tables must update automatically when:

- A result is approved.
- An approved result is corrected.
- An approved result is reversed or invalidated by an authorised administrator.

The Junior table must never be affected by Senior results, and vice versa.

The public must see the latest published official standings.

---

# 6. Module F: Reports and Public Display

## 6.1 Administrative Reports

The administrative dashboard must provide access to:

- Official Junior fixtures.
- Official Senior fixtures.
- Match schedules.
- Junior match results.
- Senior match results.
- Junior league table.
- Senior league table.
- Complete tournament results.
- Tournament statistics.

Provide the ability to:

- View reports.
- Print reports.
- Export reports to PDF.
- Export appropriate tabular reports to Excel.

PDF reports should have a professional layout suitable for printing and official distribution.

Excel exports should contain properly labelled columns and usable formatting.

## 6.2 Public Tournament Website

Build a public-facing section of the application.

The public website must be read-only. Visitors must not need an account to view published tournament information.

### Public pages

**A. Homepage**
- Tournament name and branding.
- General tournament information.
- Upcoming matches.
- Latest match results.
- Junior league table preview.
- Senior league table preview.

**B. Junior Competition**
- Junior fixtures.
- Junior match schedules.
- Junior match results.
- Junior league table.

**C. Senior Competition**
- Senior fixtures.
- Senior match schedules.
- Senior match results.
- Senior league table.

**D. Reports**
- Downloadable official fixtures.
- Downloadable match schedules.
- Downloadable league tables.
- Other approved tournament reports.

## 6.3 Publication Rules

- Draft fixtures must not automatically appear publicly.
- Only published fixtures should appear on the public website.
- Only approved results should appear as official results.
- Public league tables must use approved results only.
- Administrators should be able to publish or unpublish relevant tournament information.
- Changes to published information should be reflected on the public website.

---

# 7. User Roles and Permissions

Implement role-based access control.

The initial system should support these roles:

## 7.1 Super Admin

Full system access.

Permissions:
- Manage users and roles.
- Manage tournament settings.
- Manage teams.
- Manage ballots.
- Generate and manage fixtures.
- Schedule and reschedule matches.
- Enter and approve results.
- Correct approved results.
- View all reports.
- Export PDF and Excel reports.
- Publish and unpublish public information.
- View audit logs.

## 7.2 Committee Admin

Tournament management access.

Permissions:
- Manage teams.
- Manage ballots.
- Generate fixtures.
- Manage match schedules.
- Enter and manage match results.
- Approve and reject submitted results.
- Correct approved results, subject to the audit process.
- View reports.
- Export reports.
- Publish and unpublish tournament information.

## 7.3 Result Recorder

Limited match-result access.

Permissions:
- View assigned or available fixtures.
- Enter match results.
- Submit results for approval.
- View submission status.

Restrictions:
- Cannot approve results.
- Cannot correct approved results.
- Cannot manage ballots.
- Cannot change official fixtures.
- Cannot manage users or permissions.

## 7.4 Public Visitor

No login required.

Permissions:
- View published fixtures.
- View published match schedules.
- View approved results.
- View official league tables.
- View tournament statistics.
- Download publicly available reports.

The backend must enforce permissions. Hiding buttons in the frontend is not sufficient security.

---

# 8. Recommended Technology Stack

Use the following stack unless an existing project structure requires a justified adjustment.

## Frontend

- Next.js with TypeScript.
- App Router.
- Tailwind CSS.
- Responsive interface.
- React Hook Form for forms.
- Zod for validation.
- TanStack Query for API data fetching and caching.

## Backend

- NestJS.
- TypeScript.
- REST API.
- Prisma ORM.
- PostgreSQL database.
- JWT authentication.
- Role-based access control.
- Swagger/OpenAPI documentation.

## Reporting

- ExcelJS for Excel exports.
- A suitable PDF-generation library for PDF reports.
- Print-friendly layouts for browser printing.

## Deployment

Recommended deployment arrangement:

- Next.js frontend: Vercel.
- NestJS API: Render.
- PostgreSQL: Supabase or another managed PostgreSQL provider.

Use environment variables for all secrets and environment-specific settings.

Do not hardcode database credentials, JWT secrets, or API URLs.

---

# 9. Proposed Database Design

Design the database around the following entities.

## 9.1 tournaments

Stores tournament information.

Suggested fields:
- id
- name
- description
- location
- start_date
- end_date
- status
- created_at
- updated_at

## 9.2 competitions

Stores the Junior and Senior competitions.

Suggested fields:
- id
- tournament_id
- name
- code
- created_at
- updated_at

The competition code should distinguish JUNIOR from SENIOR.

A tournament must not have duplicate competition codes.

## 9.3 teams

Stores the four participating teams in each competition.

Suggested fields:
- id
- competition_id
- name
- suburb_name
- team_number
- status
- created_at
- updated_at

Constraints:
- A team belongs to one competition.
- A team cannot have two different team numbers in the same competition.
- Team numbers must be between 1 and 4.
- Team number assignments must be unique within a competition.

Do not introduce player registration tables in this release.

## 9.4 ballots

Stores ballot information.

Suggested fields:
- id
- competition_id
- ballot_date
- status
- recorded_by
- confirmed_by
- confirmed_at
- created_at
- updated_at

Each competition should have its own ballot.

## 9.5 ballot_assignments

Stores the number drawn by each team.

Suggested fields:
- id
- ballot_id
- team_id
- drawn_number
- created_at

Constraints:
- Each team appears once per ballot.
- Each number from 1 to 4 can be assigned only once per ballot.
- The ballot must belong to the same competition as the team.

## 9.6 fixtures

Stores official match fixtures and schedules.

Suggested fields:
- id
- competition_id
- match_number
- home_team_id
- away_team_id
- match_date
- kick_off_time
- venue
- status
- is_published
- created_by
- updated_by
- created_at
- updated_at

Constraints:
- Match numbers must be 1 to 6 within a competition.
- A team cannot play itself.
- Each fixture must involve teams from the same competition.
- Each competition must have six fixtures once fixture generation is complete.
- The fixture sequence must follow the official arrangement in Section 3.4.

## 9.7 match_results

Stores match result submissions and official results.

Suggested fields:
- id
- fixture_id
- home_goals
- away_goals
- referee
- assistant_referees
- remarks
- status
- submitted_by
- submitted_at
- approved_by
- approved_at
- created_at
- updated_at

Constraints:
- One result record per fixture.
- Goals must be non-negative integers.
- Only approved results contribute to league tables.

## 9.8 result_history

Stores result submission, approval, rejection, and correction history.

Suggested fields:
- id
- match_result_id
- action
- previous_data
- new_data
- reason
- performed_by
- performed_at

This table must preserve a reliable record of result changes.

## 9.9 users

Stores system users.

Suggested fields:
- id
- full_name
- email
- password_hash
- is_active
- created_at
- updated_at

## 9.10 roles and user_roles

Use role-based access control to assign the roles described in Section 7.

The implementation may use a role enum or related role tables, provided permissions remain clear and enforceable.

## 9.11 audit_logs

Stores important administrative activities.

Suggested fields:
- id
- user_id
- action
- entity_type
- entity_id
- old_values
- new_values
- reason
- ip_address
- created_at

Record important actions, including:
- Ballot creation and confirmation.
- Ballot changes.
- Fixture generation.
- Fixture editing and rescheduling.
- Fixture publication changes.
- Result submission.
- Result approval and rejection.
- Approved result corrections.
- User and permission changes.

## 9.12 League Table Data

The official league table should be calculated from approved match results.

Do not make the league table a manually editable source of truth.

For the initial release, calculate standings from approved results using reliable backend logic. If performance later requires cached standings, implement a controlled recalculation mechanism so cached values cannot become the authoritative source of incorrect data.

---

# 10. Backend Architecture

Use a modular monolith architecture in NestJS.

Do not create microservices for this project.

Organise the backend into modules similar to:

- AuthModule
- UsersModule
- RolesModule
- TournamentsModule
- CompetitionsModule
- TeamsModule
- BallotsModule
- FixturesModule
- ResultsModule
- StandingsModule
- ReportsModule
- PublicModule
- AuditLogsModule

Each module should have clearly separated:
- Controllers.
- Services.
- DTOs.
- Database access.
- Validation.
- Tests.

Business rules must live in the backend, not only in frontend components.

For example:
- Fixture generation must be implemented in the backend.
- Ballot uniqueness must be enforced in the backend and database.
- Result approval must be permission-protected.
- League table calculations must be performed by backend logic.

Use database transactions for operations that must succeed or fail together.

---

# 11. Frontend Application Structure

Build two main application areas.

## 11.1 Admin Dashboard

Suggested navigation:

**Dashboard**
- Tournament overview.
- Junior competition summary.
- Senior competition summary.
- Upcoming matches.
- Recent results awaiting approval.

**Tournament Setup**
- Tournament information.
- Junior teams.
- Senior teams.

**Balloting**
- Junior ballot.
- Senior ballot.
- Ballot history.

**Fixtures**
- Junior fixtures.
- Senior fixtures.
- Fixture scheduling.
- Fixture publication.

**Match Results**
- Enter results.
- Submitted results.
- Pending approvals.
- Approved results.
- Result history.

**League Tables**
- Junior standings.
- Senior standings.

**Reports**
- Fixtures.
- Results.
- League tables.
- Tournament statistics.
- PDF and Excel exports.

**Administration**
- Users.
- Roles and permissions.
- Audit logs.
- System settings.

## 11.2 Public Website

Suggested navigation:

- Home
- Junior Competition
- Senior Competition
- Fixtures
- Results
- League Tables
- Reports
- About the Tournament

The public website should use a professional football tournament design.

The interface must be clean, responsive, easy to navigate, and suitable for displaying on mobile phones.

Do not make the public website look like an administrative dashboard.

---

# 12. API Design

Use REST endpoints with consistent naming and response structures.

Suggested endpoint groups:

### Authentication
- POST /api/v1/auth/login
- POST /api/v1/auth/logout
- GET /api/v1/auth/me

### Tournament and Competitions
- GET /api/v1/tournaments
- GET /api/v1/tournaments/:id
- GET /api/v1/competitions
- GET /api/v1/competitions/:id

### Teams
- GET /api/v1/competitions/:competitionId/teams
- POST /api/v1/competitions/:competitionId/teams
- PATCH /api/v1/teams/:id
- DELETE /api/v1/teams/:id

### Ballots
- GET /api/v1/competitions/:competitionId/ballot
- POST /api/v1/competitions/:competitionId/ballot
- POST /api/v1/ballots/:id/assignments
- POST /api/v1/ballots/:id/confirm
- GET /api/v1/ballots/:id

### Fixtures
- POST /api/v1/competitions/:competitionId/fixtures/generate
- GET /api/v1/competitions/:competitionId/fixtures
- GET /api/v1/fixtures/:id
- PATCH /api/v1/fixtures/:id
- POST /api/v1/fixtures/:id/publish

### Results
- POST /api/v1/fixtures/:fixtureId/results
- PATCH /api/v1/results/:id
- POST /api/v1/results/:id/submit
- POST /api/v1/results/:id/approve
- POST /api/v1/results/:id/reject
- POST /api/v1/results/:id/correct
- GET /api/v1/results/:id/history

### Standings
- GET /api/v1/competitions/:competitionId/standings

### Reports
- GET /api/v1/reports/fixtures
- GET /api/v1/reports/results
- GET /api/v1/reports/standings
- GET /api/v1/reports/fixtures/export
- GET /api/v1/reports/results/export
- GET /api/v1/reports/standings/export

### Public API
- GET /api/v1/public/tournament
- GET /api/v1/public/competitions
- GET /api/v1/public/competitions/:competitionId/fixtures
- GET /api/v1/public/competitions/:competitionId/results
- GET /api/v1/public/competitions/:competitionId/standings

These are proposed endpoint names. The coding agent may refine them for consistency, but must preserve the required functionality and security rules.

---

# 13. Security and Data Integrity

Implement the following:

- Secure password hashing.
- JWT-based authentication.
- Role-based backend authorization.
- DTO validation.
- Database constraints.
- Protection against unauthorised result approval.
- Protection against unauthorised fixture modification.
- Audit logging for sensitive actions.
- Secure environment variable management.
- Appropriate API error handling.
- Input sanitisation where necessary.

Do not rely on frontend validation alone.

A user must not be able to bypass permissions by calling an API endpoint directly.

---

# 14. Testing Requirements

Write automated tests for the core tournament rules.

At minimum, test the following:

### Balloting
- Four teams can receive numbers 1–4.
- Duplicate numbers are rejected.
- Duplicate team assignments are rejected.
- Junior and Senior ballots remain independent.
- An incomplete ballot cannot be confirmed.

### Fixture Generation
- Exactly six fixtures are generated per competition.
- Fixtures follow the exact approved sequence.
- No team plays itself.
- No duplicate fixtures are generated.
- Fixture generation cannot proceed without a confirmed ballot.

### Match Results
- Negative goals are rejected.
- Half-time score fields do not exist.
- A result cannot be approved without being submitted.
- A Result Recorder cannot approve results.
- An unapproved result does not affect standings.
- A corrected approved result updates standings.
- Result history preserves previous values.

### League Tables
- Win awards three points.
- Draw awards one point.
- Loss awards zero points.
- GF, GA, GD, and Pts are calculated correctly.
- Only approved results count.
- Junior and Senior tables remain independent.
- The agreed tie-breaking order is applied.
- Unresolved ties are flagged for committee decision.

### Public Display
- Draft fixtures are not publicly visible.
- Published fixtures are publicly visible.
- Only approved results are shown as official results.
- Public users cannot modify tournament data.

---

# 15. Development Phases

Build the system in controlled phases. Do not attempt to implement every module at once.

## Phase 1: Project Foundation
- Inspect the existing workspace.
- Establish frontend and backend structure.
- Configure TypeScript.
- Configure PostgreSQL.
- Configure Prisma.
- Set up environment variables.
- Establish API communication.
- Set up authentication and roles.
- Configure Swagger.

**Deliverable:** A working application foundation with authentication and database connectivity.

## Phase 2: Tournament Setup and Balloting
- Create tournament.
- Create Junior and Senior competitions.
- Add four participating teams to each competition.
- Implement independent ballots.
- Implement ballot assignment validation.
- Implement ballot confirmation and locking.

**Deliverable:** Both competitions can be configured and their ballots recorded independently.

## Phase 3: Fixtures and Scheduling
- Implement fixture generation.
- Apply the exact six-match sequence.
- Implement fixture scheduling.
- Implement rescheduling.
- Implement fixture publication.
- Add audit logging.

**Deliverable:** Official Junior and Senior fixtures can be generated, scheduled, and published.

## Phase 4: Match Results
- Build result entry forms.
- Implement result submission.
- Implement approval and rejection.
- Implement result corrections.
- Implement result history.
- Add permission checks.

**Deliverable:** Match results can be entered, reviewed, approved, and corrected securely.

## Phase 5: Automated League Tables
- Implement standings calculation.
- Apply the official points system.
- Implement the agreed tie-breaking order.
- Flag unresolved ties for committee decision.
- Recalculate standings after result changes.

**Deliverable:** Accurate Junior and Senior league tables update automatically.

## Phase 6: Reports and Public Website
- Build public homepage.
- Build Junior and Senior competition pages.
- Display fixtures and results.
- Display league tables.
- Implement PDF exports.
- Implement Excel exports.
- Implement print layouts.

**Deliverable:** The public can view tournament information and download official reports.

## Phase 7: Final Testing and Deployment
- Run backend tests.
- Run frontend tests.
- Test all tournament workflows.
- Test mobile responsiveness.
- Test permissions.
- Test PDF and Excel exports.
- Prepare production environment.
- Deploy frontend, backend, and database.
- Prepare administrator documentation.

**Deliverable:** A tested and deployable tournament management system.

---

# 16. Important Instructions to the AI Coding Agent

Follow these instructions throughout development:

1. Treat this document as the approved functional blueprint for the first release.
2. Do not introduce features outside the agreed C–F scope.
3. Do not build a full player registration system.
4. Do not change the official fixture sequence.
5. Do not combine the Junior and Senior competitions.
6. Do not combine the Junior and Senior ballots.
7. Do not introduce half-time score fields.
8. Do not allow unapproved results to affect league tables.
9. Do not allow Result Recorders to approve results.
10. Do not allow approved results to be overwritten without a recorded correction history.
11. Do not invent additional tie-breakers.
12. Do not allow public visitors to modify tournament information.
13. Keep the code modular, maintainable, and properly typed.
14. Use database constraints and backend validation for important business rules.
15. Write automated tests for tournament-specific logic.
16. Do not use mock data as a substitute for completed backend functionality.
17. Do not mark a feature complete until its frontend, backend, database, validation, and tests are working.
18. Do not silently make major architectural or functional decisions that conflict with this blueprint.

## Required Working Method

Before writing substantial code:

1. Inspect the existing VS Code workspace and repository.
2. Identify existing code, installed dependencies, and project structure.
3. Report whether the workspace is empty or contains an existing project.
4. Propose the implementation structure based on the existing workspace.
5. Identify any genuine conflicts between the existing code and this blueprint.

Then implement the system phase by phase.

After completing each phase:

- Run the relevant tests.
- Fix errors before proceeding.
- Summarise what was implemented.
- List the files and modules created or changed.
- Report any outstanding issues.
- Wait for approval before moving to the next phase if the development workflow requires phase-by-phase review.

**Do not generate the entire application in one unstructured implementation. Build a reliable, tested system incrementally.**

---

# 17. Definition of a Successful First Release

The first release is considered functionally complete when:

- An administrator can create the tournament and its Junior and Senior competitions.
- Four teams can be added to each competition.
- Separate ballots can be recorded and confirmed.
- The system generates the six official fixtures in the correct order.
- Administrators can schedule and publish fixtures.
- Result Recorders can submit full-time match results.
- Administrators can approve, reject, and correct results.
- Approved results automatically update the correct league table.
- The league tables follow the official points and tie-breaking rules.
- Unresolved ties are referred to the Organising Committee.
- The public can view published fixtures, approved results, and official standings.
- Administrators can generate and download PDF and Excel reports.
- The application works on desktop and mobile devices.
- Important actions are protected by permissions and recorded in audit logs.

**End of Blueprint — Version 1.0**