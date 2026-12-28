Two additional requirements have been confirmed for the Otwetiri Football Tournament Management System. As you continue developing the project, ensure these requirements are properly incorporated into the existing system.

### 1. Player Records and Statistics

The system must maintain player records and track individual player statistics for both the Junior and Senior competitions.

These statistics will support the assessment and selection of the following tournament awards:
- Best Player
- Goal King
- Best Goalkeeper

Track relevant individual performance statistics, including goals, assists, appearances, minutes played, disciplinary records and goalkeeper statistics where applicable.

Player statistics must be accurate, verifiable and properly associated with the correct player, team, competition and match.

Remember the existing player eligibility rules:
- Each team can register a maximum of three players from outside Otwetiri.
- There is no maximum squad size.
- A player cannot represent two different suburbs.
- A Junior player may also represent the Senior team of the same suburb.
- The three-player outside-player limit applies independently to each Junior and Senior team.

### 2. Man of the Match (MOTM)

Every match must have a Man of the Match record.

The selected player must have participated in that particular match and must belong to one of the two participating teams.

The system must:
- Record the selected player against the correct fixture.
- Maintain separate MOTM statistics for Junior and Senior competitions.
- Track the total number of confirmed MOTM awards received by each player.
- Include MOTM records in player profiles and statistical reports.
- Display confirmed MOTM selections on the public match information pages.
- Preserve the history of changes to MOTM selections.

### 3. Best Player Award Assessment

MOTM awards must contribute to the statistical assessment of candidates for Best Player.

The Best Player assessment should consider MOTM totals alongside other relevant individual performance statistics, such as goals, assists and appearances.

**Important:** The system must not automatically declare the player with the highest statistical score or most MOTM awards as Best Player. Statistics should help the Organising Committee assess candidates, but the Organising Committee retains final authority over the award decision.

### 4. Implementation Instructions

Do not treat these requirements as separate standalone applications or create unnecessary duplicate functionality.

Integrate them into the existing project architecture, database design, backend services, admin dashboard, public interface, reporting and testing.

Before making changes, review the existing implementation and identify the appropriate integration points. Reuse existing components and structures where practical.

Preserve all previously agreed tournament rules and functionality. Do not remove or weaken existing features while incorporating these additions.

Continue with the current development phase and workflow. Do not restart the project or unnecessarily rebuild completed work.