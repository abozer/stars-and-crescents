# Turning on nicknames and leaderboards

This is optional. Players pick a nickname (no sign-in, no email) and every puzzle gets a leaderboard.
It runs on [Supabase](https://supabase.com) (free plan). Until `online.js` has your project's URL
and key, the game stays fully offline and shows no nickname or trophy buttons.

Supabase moves its menus around now and then, so names below may differ slightly.

## 1. Create the project

Sign up at supabase.com and create a new project (any name, a region near your players).
Save the database password somewhere safe; the game doesn't need it.

## 2. Create the tables and rules

Open **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql), press **Run**.
It creates nicknames and scores, the rules for who can read and change what, and the
"remove my nickname" function. Running it again is safe.

## 3. Allow anonymous players

**Authentication → Sign In / Providers**: turn on **Allow anonymous sign-ins** and save.
This is what lets a browser own a nickname without anyone signing in.

## 4. Connect the game

1. **Project Settings → API Keys** (or **API**): copy the **Project URL** and the **publishable**
   key (called **anon public** on older projects). Both are meant to be public.
   Never put the **secret** / **service_role** key in the game.
2. Put them at the top of `online.js`:

   ```js
   const SUPABASE_URL = "https://your-project.supabase.co";
   const SUPABASE_KEY = "sb_publishable_…";
   ```

3. Publish the site. A person icon appears in the top bar, and a trophy next to the puzzle name.

## Good to know

- **A nickname belongs to one browser.** Clearing site data or switching devices means picking a new one.
- **Free projects pause** after about a week with no activity. Resume from the Supabase dashboard,
  or add a scheduled job that visits the site daily.
- **Times are measured in the player's browser**, so a determined player could fake one. Fine among friends.
- **Abuse**: anyone can create nicknames. Supabase limits how many anonymous players one address can
  create per hour; you can lower that under **Authentication → Rate Limits**, or turn on a CAPTCHA.
- **Privacy**: see [`privacy.html`](privacy.html). Players can remove their nickname and times from the person icon.
