# Sharefold Media

A task workspace with separate staff and management boards, calendar views, task attachments, and a management asset inventory. Managers can also connect Setmore, Synology WebDAV, and the OpenAI API.

## Run locally

Use Python 3.12. The server uses the Python standard library.

```sh
python server.py rotate staff
python server.py rotate management
python server.py
```

The first two commands generate separate access codes. Save them securely. Running a rotation command again replaces that role’s code and ends its active sessions. Open `http://localhost:3000` and sign in with the appropriate access code.

SQLite creates `workspace.sqlite3` on first run and stores tasks, attachments, inventory, and integration settings there. Set `SHAREFOLD_DB` to place the database on persistent storage. `PORT` defaults to `3000`. For remote access, serve the application over HTTPS.

## Connect integrations

- **Setmore appointments.** In Setmore calendar settings, enter the secret Google Calendar iCal address for a calendar synced with Setmore.
- **Setmore customers.** In the private management board, connect with a Setmore API refresh token.
- **AI Assistant.** Set the server secret `OPENAI_API_KEY`. The optional `SHAREFOLD_OPENAI_MODEL` defaults to `gpt-5-mini`.
- **Synology files.** Set `SYNOLOGY_WEBDAV_URL`, `SYNOLOGY_USERNAME`, and `SYNOLOGY_PASSWORD` on the server. The URL must point to a reachable HTTPS WebDAV shared folder. Use an account with read-only access to the folder.

Keep access codes, API keys, passwords, and the live database outside the repository.
