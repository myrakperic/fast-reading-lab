# Reading Lab secure backend setup

Reading Lab uses Supabase Auth and PostgreSQL so students can create password-protected accounts and teachers can see metrics only for students enrolled in their classes.

## 1. Create and initialize Supabase

1. Create a Supabase project.
2. In its SQL editor, run `supabase/migrations/202612160001_accounts_and_progress.sql`.
3. In **Authentication → URL Configuration**, set the Site URL to the deployed Reading Lab URL and add the local/deployed redirect URLs you use.
4. Keep email confirmation enabled for production. Configure an SMTP provider before inviting real students so confirmation and password-reset mail is reliable.

## 2. Connect the browser app

Open **Project Settings → API** and copy the Project URL and browser anon/publishable key into `supabase-config.js`:

```js
window.READING_LAB_CONFIG = {
  supabaseUrl: "https://YOUR_PROJECT.supabase.co",
  supabaseAnonKey: "YOUR_BROWSER_ANON_KEY"
};
```

The anon key is designed for browser use. Row-level security protects the data. Never put the service-role key, a database password, or an SMTP password in this repository.

## 3. Issue a teacher invite

Teacher accounts require a one-time invite, so a student cannot obtain teacher access by changing the registration form. Generate a random code, give it privately to one teacher, and insert only its hash in the SQL editor:

```sql
insert into public.teacher_invites (code_hash, label, expires_at)
values (
  extensions.digest(upper(trim('REPLACE-WITH-A-RANDOM-TEACHER-CODE')), 'sha256'),
  'Teacher name or school',
  now() + interval '14 days'
);
```

The code is consumed when the teacher confirms and signs in. Create a separate code for every teacher.

## 4. Classroom flow

1. A teacher creates an account with a valid invite code.
2. The teacher creates a class in the teacher dashboard and shares its eight-character class code.
3. Students create their own accounts and enter the class code during registration or later on the account page.
4. The teacher can read progress only for students enrolled in a class they own. Students can read and update only their own progress.

## Security notes

- Supabase hashes account passwords; Reading Lab never stores or receives plaintext passwords.
- PostgreSQL row-level security enforces student and teacher boundaries in the database, not only in the interface.
- Teacher promotion happens only through a server-side function with a single-use hashed invite.
- The browser uses only the least-privileged anon key. Administrative work stays in the Supabase dashboard.
- The page includes a restrictive Content Security Policy. Configure the same policy as an HTTP response header in production, and add `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, and an appropriate `Permissions-Policy` at the host.
- Progress records include question results and B.E.S.T. benchmark aggregates. Do not collect birth dates, student IDs, or other information the app does not need.
- Before using the app with students, have the school or district review FERPA/COPPA obligations, retention rules, parental-consent requirements, vendor agreements, and incident-response procedures.

## B.E.S.T. and FAST-style reporting

Question-level results are grouped under their full Florida benchmark codes, such as `ELA.9.R.1.1`. The teacher dashboard reports attempts, accuracy, a formative practice indicator, and recent trend for each benchmark.

The FAST-style practice estimate maps the student's cumulative Reading Lab accuracy to Florida's published Grade 9 or Grade 10 ELA Reading achievement-band scale. A neutral prior reduces extreme estimates from very few questions. It is intentionally labeled as a **Reading Lab practice estimate** because an authentic FAST scale score requires the state's calibrated item-response model and secure test form.

- Grade 9 reference bands: 174–223, 224–241, 242–253, 254–266, 267–303.
- Grade 10 reference bands: 179–229, 230–246, 247–257, 258–270, 271–308.
- Level 3 is **On Grade Level**, Level 4 is **Proficient**, and Level 5 is **Exemplary** in Florida's published descriptions.

References: [Florida's B.E.S.T. ELA standards](https://www.fldoe.org/core/fileparse.php/7539/urlt/elabeststandardsfinal.pdf) and the [2026–27 FAST Grades 3–10 fact sheet](https://www.fldoe.org/core/fileparse.php/20102/urlt/2627FASTGrd310FS.pdf).
