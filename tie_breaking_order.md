### Official League Table Tie-Breaking Logic

Implement the following exact ranking criteria in the backend:

1. Overall points (descending).
2. Overall goal difference (descending).
3. Head-to-head comparison:
   - **Exactly two tied teams:** Compare their direct match result. The team that won the match ranks higher. If their direct match was drawn, proceed to criterion 4.
   - **Three or more tied teams:** Generate a head-to-head mini-league using all completed matches among the tied teams only. Calculate mini-league points, mini-league goal difference, and mini-league goals scored. Compare these statistics in that order, all in descending order.
4. Overall goals scored (descending).
5. If teams remain tied after all applicable criteria, flag the affected positions for a final Organising Committee decision. Do not assign an arbitrary ranking.

For a multi-team tie, apply the mini-league comparison to the entire tied group. If the mini-league criteria separate some teams but leave a smaller group tied, recalculate the mini-league for that remaining tied subgroup before proceeding to overall goals scored.

The same logic must apply independently to Junior and Senior league tables.

Write automated tests for:
- Two tied teams where one defeated the other.
- Two tied teams whose direct match ended in a draw.
- Three tied teams separated by mini-league points.
- Three tied teams separated by mini-league goal difference.
- Three tied teams separated by mini-league goals scored.
- A tie that remains unresolved and requires Organising Committee intervention.