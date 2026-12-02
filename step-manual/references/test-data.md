# Test data

The aim is enough rows to show the chosen flows, not a full database.

1. **Pick the rows.** For each screen of a chosen flow, read the code to list the tables it reads. Follow required links until you reach tables that already have rows. Show the user the list: table, how many rows, why.
2. **Two systems.** Use the same order number, code or id on both sides, so the two pictures match. When the push between them does not work in the test setup, add the result row to the second system directly. Tell the user that this hides the broken push.
3. **Make up everything.** Fake names, phones and addresses, marked clearly, for example a `DEMO-` code. Never copy production rows, not even a few. When only production has the needed shape, read the schema, never the rows.
4. **Find how the project adds data:** its seed command, factory or fixtures come first, then its API, then SQL. Write the script in `step-manual/seed/`, with a second script that removes exactly the rows it added.
5. **Prove the target.** Print the host and database name (never the password). Ask the user to confirm that exact name is a test one. Stop when the name or host looks like production, or when the user is not sure.
6. **Show, then run.** Show the script. Run it only after the user says yes to that script and that database. Wrap it in one transaction, with a check that stops when the `DEMO-` rows already exist.
7. **Look.** Open each screen, and write what is still empty.
