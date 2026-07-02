# Publish h.com

This app needs a Node hosting provider because accounts, blogs, and comments use server APIs.

## Upload Settings

- Root directory: this `h.com` folder
- Build command: none
- Start command: `npm start`
- Port: use the provider's `PORT` environment variable

## Data

The demo data is created automatically on first run. Real accounts, blogs, likes, and comments are saved in:

```text
data/db.json
```

For a real public site, choose a host with persistent disk/storage, or replace `data/db.json` with a managed database before inviting real users.

## After Publishing

Open the public URL from your host. The static `file://` version cannot create accounts because the account system needs the Node server.
