# Turning on online play

Online play is optional. Players sign in with their email and an 8-digit code (no password),
pick a nickname, and get their puzzles saved online and leaderboards for every puzzle.
It runs on [Supabase](https://supabase.com) (free plan). Until `online.js` has your project's
URL and key, the game stays fully offline and shows no sign-in button.

Supabase moves its menus around now and then, so names below may differ slightly.

## 1. Create the project

1. Sign up at supabase.com and create a new project (any name, a region near your players).
   Save the database password somewhere safe; the game doesn't need it.

## 2. Create the tables and rules

1. Open **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql), press **Run**.
   It creates nicknames, saved progress and scores, the rules for who can read and change what,
   and account deletion. Running it again is safe.

## 3. Sign-in with 8-digit codes

1. **Authentication → Sign In / Providers → Email**: keep Email enabled, set **Email OTP Length** to `8`,
   and **Email OTP Expiration** to `600` seconds (10 minutes).
2. **Authentication → URL Configuration**: set **Site URL** to `https://abozer.github.io/stars-and-crescents/`.
3. **Authentication → Emails → Templates**: in both **Magic Link** and **Confirm signup**, replace the
   message so it shows the code instead of a link. Subject: `Your Stars & Crescents code`, body:

   ```html
   <h2>Your sign-in code</h2>
   <p style="font-size:28px;letter-spacing:6px;font-weight:bold">{{ .Token }}</p>
   <p>Enter it in Stars & Crescents. It expires in 10 minutes.</p>
   <p>If you didn't ask for this, you can ignore this email.</p>
   ```

## 4. Sending emails to your players

Supabase's built-in email sender is only for trying things out: it sends a few emails an hour,
and only to people on your Supabase team. For friends to sign in, connect an email service under
**Authentication → Emails → SMTP Settings**. Two common free options:

- **Resend**: reliable delivery, but you need a domain of your own to send from (a `github.io` address won't do).
- **Brevo**: lets you send from one verified address you already have; emails are more likely to land in spam.

## 5. Connect the game

1. **Project Settings → API Keys** (or **API**): copy the **Project URL** and the **publishable**
   key (called **anon public** on older projects). Both are meant to be public.
   Never use the **secret** / **service_role** key in the game.
2. Put them at the top of `online.js`:

   ```js
   const SUPABASE_URL = "https://your-project.supabase.co";
   const SUPABASE_KEY = "sb_publishable_…";
   ```

3. Publish the site. A person icon appears in the top bar, and a trophy next to the puzzle name.

## Good to know

- **Free projects pause** after about a week with no activity. Resume from the Supabase dashboard,
  or add a scheduled job that visits the site daily.
- **Times are measured in the player's browser**, so a determined player could fake one. Fine among friends.
- **Privacy**: see [`privacy.html`](privacy.html). Players can delete their account from the person icon.
