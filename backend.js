"use strict";

(() => {
  const config = window.READING_LAB_CONFIG ?? {};
  const standardNames = {
    "R.1.1":"Literary Elements", "R.1.2":"Theme", "R.1.3":"Perspective and Point of View",
    "R.1.4":"Poetry", "R.2.1":"Structure", "R.2.2":"Central Idea",
    "R.2.3":"Purpose and Perspective", "R.2.4":"Argument",
    "R.3.1":"Interpreting Figurative Language", "R.3.2":"Paraphrasing and Summarizing",
    "R.3.3":"Comparative Reading", "R.3.4":"Understanding Rhetoric",
    "V.1.1":"Academic Vocabulary", "V.1.2":"Morphology", "V.1.3":"Context and Connotation"
  };
  const fastRanges = {
    9:{min:174,max:303,levels:[[174,223],[224,241],[242,253],[254,266],[267,303]]},
    10:{min:179,max:308,levels:[[179,229],[230,246],[247,257],[258,270],[271,308]]}
  };
  const fastLevelNames = ["Well Below Grade Level","Below Grade Level","On Grade Level","Proficient","Exemplary"];
  const state = {
    client:null, session:null, profile:null, options:null, ready:false,
    syncTimer:null, pending:new Map(), syncing:false, flash:"",
    dashboardClassId:null, dashboardStudentId:null
  };

  const configured = () => Boolean(config.supabaseUrl && config.supabaseAnonKey);
  const accountLink = () => document.querySelector("[data-account-link]");
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
  const formatDate = value => value ? new Intl.DateTimeFormat(undefined,
    {month:"short",day:"numeric",year:"numeric"}).format(new Date(value)) : "—";
  const percent = (correct, answered) => answered ? Math.round(correct/answered*100)+"%" : "—";
  const messageFrom = error => error?.message ?? "Something went wrong. Please try again.";

  function practiceEstimate(grade,correct,answered) {
    const range=fastRanges[grade] ?? fastRanges[9];
    if (!answered) return {score:null,level:null,label:"Not enough evidence",answered};
    // A small neutral prior prevents a single right or wrong answer from looking definitive.
    const adjusted=(correct+5)/(answered+10);
    const score=Math.round(range.min+adjusted*(range.max-range.min));
    const level=Math.max(1,range.levels.findIndex(([,high])=>score<=high)+1);
    return {score,level,label:fastLevelNames[level-1],answered};
  }

  function progressTimeline(events,grade) {
    const previous=new Map(), points=[];
    let answered=0,correct=0;
    [...events].filter(row=>row.grade===grade).sort((a,b)=>new Date(a.recorded_at)-new Date(b.recorded_at)).forEach(event=>{
      const key=event.activity_id, prior=previous.get(key) ?? {questions_answered:0,questions_correct:0};
      const reset=event.questions_answered<prior.questions_answered;
      const deltaAnswered=event.questions_answered-(reset ? 0 : prior.questions_answered);
      const deltaCorrect=event.questions_correct-(reset ? 0 : prior.questions_correct);
      previous.set(key,event);
      if (deltaAnswered<=0) return;
      answered+=deltaAnswered; correct+=Math.max(0,deltaCorrect);
      points.push({...practiceEstimate(grade,correct,answered),at:event.recorded_at});
    });
    if (points.length<=14) return points;
    const sampled=[];
    for(let index=0;index<14;index++) sampled.push(points[Math.round(index*(points.length-1)/13)]);
    return sampled;
  }

  function practiceGraph(events,grade) {
    const range=fastRanges[grade] ?? fastRanges[9], points=progressTimeline(events,grade);
    const width=720,height=260,left=52,right=18,top=18,bottom=38;
    const x=index=>left+(points.length<2 ? (width-left-right)/2 : index*(width-left-right)/(points.length-1));
    const y=score=>top+(range.max-score)*(height-top-bottom)/(range.max-range.min);
    const bands=range.levels.map(([low,high],index)=>{
      const bandTop=y(high),bandBottom=y(low);
      return `<rect class="score-band score-band-${index+1}" x="${left}" y="${bandTop.toFixed(1)}" width="${width-left-right}" height="${Math.max(1,bandBottom-bandTop).toFixed(1)}"></rect>
        <text class="score-band-label" x="${left+7}" y="${Math.min(bandBottom-3,bandTop+14).toFixed(1)}">L${index+1}</text>`;
    }).join("");
    const line=points.length ? `<polyline class="score-line" points="${points.map((point,index)=>x(index).toFixed(1)+","+y(point.score).toFixed(1)).join(" ")}"></polyline>${points.map((point,index)=>
      `<circle class="score-point" cx="${x(index).toFixed(1)}" cy="${y(point.score).toFixed(1)}" r="4"><title>${formatDate(point.at)} · estimate ${point.score} · Level ${point.level}</title></circle>`).join("")}` : "";
    const ticks=range.levels.map(([,high],index)=>`<text class="score-axis-label" x="${left-7}" y="${(y(high)+4).toFixed(1)}" text-anchor="end">${high}</text>${index===0 ? `<text class="score-axis-label" x="${left-7}" y="${(y(range.min)+4).toFixed(1)}" text-anchor="end">${range.min}</text>` : ""}`).join("");
    return `<div class="score-graph"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Reading Lab estimated score progression for grade ${grade}">
      ${bands}${ticks}<line class="score-proficient-line" x1="${left}" x2="${width-right}" y1="${y(range.levels[3][0]).toFixed(1)}" y2="${y(range.levels[3][0]).toFixed(1)}"></line>
      <text class="score-proficient-label" x="${width-right-4}" y="${(y(range.levels[3][0])-5).toFixed(1)}" text-anchor="end">Proficient threshold</text>${line}
      <text class="score-axis-title" x="${left}" y="${height-9}">${points.length ? "First recorded work" : "No recorded work yet"}</text><text class="score-axis-title" x="${width-right}" y="${height-9}" text-anchor="end">Latest work</text>
      </svg></div>`;
  }

  function setHeader() {
    const link = accountLink();
    if (!link) return;
    link.textContent = state.profile ? state.profile.display_name : "Sign in";
    link.href = state.profile?.role === "teacher" ? "#teacher" : "#account";
  }

  function page(title, body, eyebrow = "Reading Lab account") {
    return `<section class="account-page"><div class="eyebrow">${escapeHtml(eyebrow)}</div>
      <h1 class="page-title" tabindex="-1">${escapeHtml(title)}</h1>${state.flash ?
      `<p class="account-message" role="status">${escapeHtml(state.flash)}</p>` : ""}${body}</section>`;
  }

  function renderUnconfigured(target) {
    target.innerHTML = page("Connect the secure backend", `<div class="panel setup-panel">
      <p>Account storage is not configured yet. The reading practice still works locally, but sign-in and teacher reporting need the Supabase project credentials.</p>
      <p>Run the included database migration, then add the project URL and browser anon key to <code>supabase-config.js</code>. Never put a service-role key in this site.</p>
      <p><a class="btn" href="./BACKEND_SETUP.md">Open setup instructions</a></p></div>`);
  }

  function authForms() {
    return `<div class="auth-grid">
      <form class="panel account-form" data-account-form="signin">
        <h2>Sign in</h2><p class="muted">Use the email and password for your Reading Lab account.</p>
        <label>Email<input name="email" type="email" autocomplete="email" required></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
        <button class="btn" type="submit">Sign in</button>
        <button class="inline-button" type="button" data-account-action="reset-password">Forgot password?</button>
        <p class="notice" data-form-status role="status"></p>
      </form>
      <form class="panel account-form" data-account-form="signup">
        <h2>Create an account</h2><p class="muted">Student accounts can join a teacher’s class. Teacher accounts require a one-time school invite.</p>
        <label>Full name<input name="display_name" autocomplete="name" minlength="2" maxlength="80" required></label>
        <label>Email<input name="email" type="email" autocomplete="email" required></label>
        <label>Password<input name="password" type="password" autocomplete="new-password" minlength="8" required><small>Use at least 8 characters.</small></label>
        <label>Account type<select name="account_type" data-account-type><option value="student">Student</option><option value="teacher">Teacher</option></select></label>
        <label data-student-field>Grade<select name="grade_level"><option value="9">Grade 9</option><option value="10">Grade 10</option></select></label>
        <label data-student-field>Class code <span class="optional">optional</span><input name="class_code" maxlength="12" autocomplete="off"></label>
        <label data-teacher-field hidden>Teacher invite code<input name="teacher_invite" maxlength="40" autocomplete="off"></label>
        <button class="btn" type="submit">Create account</button>
        <p class="notice" data-form-status role="status"></p>
      </form></div>`;
  }

  async function accountBody(target) {
    if (!state.profile) {
      target.innerHTML = page("Sign in or create an account", authForms());
      return;
    }
    const profile = state.profile;
    let classes = [];
    if (profile.role === "student") {
      const {data:enrollments} = await state.client.from("enrollments")
        .select("classroom_id,joined_at").eq("student_id", profile.id);
      const ids = (enrollments ?? []).map(row => row.classroom_id);
      if (ids.length) {
        const {data} = await state.client.from("classrooms")
          .select("id,name,grade_level,join_code").in("id", ids).eq("archived", false);
        classes = data ?? [];
      }
    } else {
      const {data} = await state.client.from("classrooms")
        .select("id,name,grade_level,join_code").eq("teacher_id", profile.id).eq("archived", false);
      classes = data ?? [];
    }
    const classList = classes.length ? `<ul class="class-list">${classes.map(room =>
      `<li><strong>${escapeHtml(room.name)}</strong><span>${room.grade_level ? "Grade "+room.grade_level : "Grades 9–10"}${profile.role === "teacher" ? " · Code "+escapeHtml(room.join_code) : ""}</span></li>`).join("")}</ul>`
      : `<p class="muted">${profile.role === "teacher" ? "No classes created yet." : "You have not joined a class yet."}</p>`;
    const roleTools = profile.role === "teacher" ?
      `<div class="actions"><a class="btn" href="#teacher">Open teacher dashboard</a></div>` :
      `<form class="inline-form" data-account-form="join-class"><label>Join a class with your teacher’s code<input name="class_code" maxlength="12" required></label><button class="btn" type="submit">Join class</button><p class="notice" data-form-status role="status"></p></form>
      <details class="teacher-claim"><summary>Use a teacher invite</summary><form class="inline-form" data-account-form="claim-teacher"><label>One-time teacher invite code<input name="teacher_invite" maxlength="40" required></label><button class="btn" type="submit">Verify teacher account</button><p class="notice" data-form-status role="status"></p></form></details>`;
    target.innerHTML = page(profile.display_name, `<div class="account-layout">
      <section class="panel"><h2>${profile.role === "teacher" ? "Teacher account" : "Student account"}</h2>
        <p>${escapeHtml(state.session.user.email)}</p>${roleTools}
        <button class="btn light" type="button" data-account-action="signout">Sign out</button></section>
      <section class="panel"><h2>${profile.role === "teacher" ? "Your classes" : "My class"}</h2>${classList}</section>
    </div>`, "Secure account");
  }

  function setupFormListeners() {
    document.addEventListener("change", event => {
      if (!event.target.matches("[data-account-type]")) return;
      const form = event.target.form, teacher = event.target.value === "teacher";
      form.querySelectorAll("[data-teacher-field]").forEach(node => node.hidden = !teacher);
      form.querySelectorAll("[data-student-field]").forEach(node => node.hidden = teacher);
      form.elements.teacher_invite.required = teacher;
    });

    document.addEventListener("submit", async event => {
      const form = event.target.closest("[data-account-form]");
      if (!form) return;
      event.preventDefault();
      const submit = form.querySelector('[type="submit"]');
      const status = form.querySelector("[data-form-status]");
      if (submit) submit.disabled = true;
      if (status) status.textContent = "Working…";
      try {
        await handleForm(form.dataset.accountForm, new FormData(form));
        if (status) status.textContent = state.flash;
      } catch (error) {
        if (status) status.textContent = messageFrom(error);
      } finally {
        if (submit) submit.disabled = false;
      }
    });

    document.addEventListener("click", async event => {
      const button = event.target.closest("[data-account-action]");
      if (!button) return;
      const action = button.dataset.accountAction;
      try {
        if (action === "signout") {
          await flushProgress();
          await state.client.auth.signOut();
          location.hash = "account";
        } else if (action === "reset-password") {
          const email = button.form?.elements.email.value.trim();
          if (!email) throw new Error("Enter your email first.");
          const {error} = await state.client.auth.resetPasswordForEmail(email,
            {redirectTo: location.origin+location.pathname+"#account"});
          if (error) throw error;
          button.form.querySelector("[data-form-status]").textContent = "Password reset email sent.";
        } else if (action === "copy-code") {
          await navigator.clipboard.writeText(button.dataset.code);
          button.textContent = "Copied";
        } else if (action === "student-detail") {
          state.dashboardStudentId = button.dataset.studentId;
          await renderTeacher(document.querySelector("main"));
        } else if (action === "back-roster") {
          state.dashboardStudentId = null;
          await renderTeacher(document.querySelector("main"));
        } else if (action === "refresh-dashboard") {
          await renderTeacher(document.querySelector("main"));
        }
      } catch (error) {
        state.flash = messageFrom(error);
        state.options.refresh();
      }
    });

    document.addEventListener("change", event => {
      if (!event.target.matches("[data-class-filter]")) return;
      state.dashboardClassId = event.target.value;
      state.dashboardStudentId = null;
      renderTeacher(document.querySelector("main"));
    });
  }

  async function handleForm(kind, values) {
    if (kind === "signin") {
      const {error} = await state.client.auth.signInWithPassword({
        email:values.get("email").trim(), password:values.get("password")
      });
      if (error) throw error;
      state.flash = "Signed in. Your saved progress is syncing.";
      return;
    }
    if (kind === "signup") {
      const accountType = values.get("account_type");
      const invite = values.get("teacher_invite")?.trim();
      const classCode = values.get("class_code")?.trim();
      if (accountType === "teacher" && !invite) throw new Error("A teacher invite code is required.");
      if (invite) sessionStorage.setItem("reading-lab-pending-teacher-invite", invite);
      if (classCode) sessionStorage.setItem("reading-lab-pending-class-code", classCode);
      const {data,error} = await state.client.auth.signUp({
        email:values.get("email").trim(), password:values.get("password"),
        options:{data:{display_name:values.get("display_name").trim(),
          grade_level:accountType === "student" ? values.get("grade_level") : null}}
      });
      if (error) throw error;
      if (data.session) {
        await loadAccount(data.session);
        state.flash = "Account created and signed in.";
      } else {
        state.flash = "Account created. Check your email to confirm it, then sign in.";
      }
      state.options.refresh();
      return;
    }
    if (kind === "join-class") {
      const {error} = await state.client.rpc("join_classroom", {class_code:values.get("class_code")});
      if (error) throw error;
      state.flash = "Class joined. Your teacher can now see your Reading Lab metrics.";
      state.options.refresh();
      return;
    }
    if (kind === "claim-teacher") {
      const {error} = await state.client.rpc("claim_teacher_invite", {invite_code:values.get("teacher_invite")});
      if (error) throw error;
      await loadAccount(state.session);
      state.flash = "Teacher account verified.";
      location.hash = "teacher";
      return;
    }
    if (kind === "create-class") {
      const grade = values.get("grade_level");
      const {error} = await state.client.from("classrooms").insert({
        teacher_id:state.profile.id, name:values.get("name").trim(),
        grade_level:grade ? Number(grade) : null
      });
      if (error) throw error;
      state.flash = "Class created.";
      await renderTeacher(document.querySelector("main"));
    }
  }

  async function completePendingClaims() {
    const invite = sessionStorage.getItem("reading-lab-pending-teacher-invite");
    if (invite) {
      const {error} = await state.client.rpc("claim_teacher_invite", {invite_code:invite});
      if (error) throw error;
      sessionStorage.removeItem("reading-lab-pending-teacher-invite");
    }
    const classCode = sessionStorage.getItem("reading-lab-pending-class-code");
    if (classCode) {
      const {error} = await state.client.rpc("join_classroom", {class_code:classCode});
      if (error) throw error;
      sessionStorage.removeItem("reading-lab-pending-class-code");
    }
  }

  async function loadAccount(session) {
    state.session = session;
    if (!session) {
      state.profile = null;
      state.pending.clear();
      setHeader();
      return;
    }
    try { await completePendingClaims(); }
    catch (error) { state.flash = messageFrom(error); }
    const {data,error} = await state.client.from("profiles").select("id,display_name,role,grade_level")
      .eq("id", session.user.id).single();
    if (error) throw error;
    state.profile = data;
    setHeader();
    if (data.role === "student") await mergeCloudProgress();
  }

  async function mergeCloudProgress() {
    const {data,error} = await state.client.from("progress_attempts")
      .select("grade,activity_id,run_state,client_updated_at").eq("student_id", state.profile.id);
    if (error) throw error;
    const remote = new Map((data ?? []).map(row => [row.grade+":"+row.activity_id,row]));
    const upload = [];
    for (const grade of [9,10]) {
      const library = state.options.libraries[grade];
      for (const [activityId,localRun] of Object.entries(library.saved)) {
        const key = grade+":"+activityId, cloud = remote.get(key);
        const localTime = Date.parse(localRun.updatedAt ?? 0), cloudTime = Date.parse(cloud?.client_updated_at ?? 0);
        if (cloud && cloudTime >= localTime) library.saved[activityId] = cloud.run_state;
        else {
          if (!localRun.updatedAt) localRun.updatedAt = new Date().toISOString();
          const snapshot = state.options.snapshotFor(grade,activityId,localRun);
          if (snapshot) upload.push(snapshot);
        }
        remote.delete(key);
      }
      for (const row of remote.values()) {
        if (row.grade === grade) library.saved[row.activity_id] = row.run_state;
      }
      localStorage.setItem(library.storageKey, JSON.stringify(library.saved));
    }
    if (upload.length) await upsertSnapshots(upload);
    state.options.refresh();
  }

  function record(snapshot) {
    if (!snapshot || state.profile?.role !== "student") return;
    state.pending.set(snapshot.grade+":"+snapshot.activity_id, snapshot);
    clearTimeout(state.syncTimer);
    state.syncTimer = setTimeout(flushProgress, 750);
  }

  async function upsertSnapshots(snapshots) {
    if (!snapshots.length || state.profile?.role !== "student") return;
    const rows = snapshots.map(snapshot => ({...snapshot,student_id:state.profile.id}));
    const {error} = await state.client.from("progress_attempts").upsert(rows,
      {onConflict:"student_id,grade,activity_id"});
    if (error) throw error;
  }

  async function flushProgress() {
    if (state.syncing || !state.pending.size || state.profile?.role !== "student") return;
    state.syncing = true;
    const snapshots = [...state.pending.values()];
    state.pending.clear();
    try { await upsertSnapshots(snapshots); }
    catch (error) {
      snapshots.forEach(snapshot => state.pending.set(snapshot.grade+":"+snapshot.activity_id,snapshot));
      console.error("Reading Lab progress sync failed", error);
    } finally { state.syncing = false; }
  }

  function standardSummary(attempts, events) {
    const totals = {};
    for (const attempt of attempts) {
      for (const [code,result] of Object.entries(attempt.standard_results ?? {})) {
        totals[code] ??= {answered:0,correct:0};
        totals[code].answered += Number(result.answered ?? 0);
        totals[code].correct += Number(result.correct ?? 0);
      }
    }
    for (const [code,total] of Object.entries(totals)) total.trend = standardTrend(events,code);
    return totals;
  }

  function standardTrend(events, code) {
    const previous = new Map(), increments = [];
    [...events].sort((a,b) => new Date(a.recorded_at)-new Date(b.recorded_at)).forEach(event => {
      const current = event.standard_results?.[code];
      if (!current) return;
      const key = event.activity_id+":"+code, prior = previous.get(key) ?? {answered:0,correct:0};
      const reset = current.answered < prior.answered;
      const answered = current.answered-(reset ? 0 : prior.answered);
      const correct = current.correct-(reset ? 0 : prior.correct);
      if (answered > 0) increments.push({answered,correct});
      previous.set(key,current);
    });
    if (increments.length < 2) return null;
    const split = Math.ceil(increments.length/2);
    const rate = rows => rows.reduce((n,row)=>n+row.correct,0)/rows.reduce((n,row)=>n+row.answered,0)*100;
    return Math.round(rate(increments.slice(split))-rate(increments.slice(0,split)));
  }

  function mastery(result) {
    if (result.answered < 3) return ["More evidence needed","neutral"];
    const rate = result.correct/result.answered;
    if (rate >= .8) return ["On track","good"];
    if (rate >= .6) return ["Developing","developing"];
    return ["Needs support","support"];
  }

  function studentSummary(student, attempts) {
    const answered = attempts.reduce((sum,row)=>sum+row.questions_answered,0);
    const correct = attempts.reduce((sum,row)=>sum+row.questions_correct,0);
    const completed = attempts.filter(row=>row.completed).length;
    const ordered = [...attempts].sort((a,b)=>new Date(b.updated_at)-new Date(a.updated_at));
    const latest = ordered[0], levelAttempt = ordered.find(row=>row.current_level || row.activity_stage);
    const level = levelAttempt?.current_level ?? levelAttempt?.activity_stage ?? null;
    const levelComplete = level ? attempts.filter(row=>row.completed && row.activity_stage===level && row.activity_id.startsWith("level-set-")).length : 0;
    const grade=student.grade_level ?? latest?.grade ?? 9;
    return {student,answered,correct,completed,latest,level,levelComplete,grade,
      estimate:practiceEstimate(grade,correct,answered)};
  }

  async function dashboardData() {
    const {data:classes,error:classError} = await state.client.from("classrooms")
      .select("id,name,grade_level,join_code,created_at").eq("teacher_id",state.profile.id).eq("archived",false)
      .order("created_at");
    if (classError) throw classError;
    if (!classes.length) return {classes,room:null,students:[],attempts:[],events:[]};
    if (!state.dashboardClassId || !classes.some(room=>room.id===state.dashboardClassId)) state.dashboardClassId=classes[0].id;
    const room = classes.find(item=>item.id===state.dashboardClassId);
    const {data:enrollments,error:enrollmentError} = await state.client.from("enrollments")
      .select("student_id,joined_at").eq("classroom_id",room.id);
    if (enrollmentError) throw enrollmentError;
    const ids = enrollments.map(row=>row.student_id);
    if (!ids.length) return {classes,room,students:[],attempts:[],events:[]};
    const [profilesResult,attemptsResult,eventsResult] = await Promise.all([
      state.client.from("profiles").select("id,display_name,grade_level").in("id",ids).order("display_name"),
      state.client.from("progress_attempts").select("student_id,grade,activity_id,activity_title,activity_type,activity_stage,current_level,questions_answered,questions_correct,questions_total,completed,standard_results,updated_at").in("student_id",ids).order("updated_at",{ascending:false}),
      state.client.from("progress_events").select("student_id,grade,activity_id,activity_stage,current_level,questions_answered,questions_correct,questions_total,completed,standard_results,recorded_at").in("student_id",ids).order("recorded_at",{ascending:true})
    ]);
    if (profilesResult.error) throw profilesResult.error;
    if (attemptsResult.error) throw attemptsResult.error;
    if (eventsResult.error) throw eventsResult.error;
    return {classes,room,students:profilesResult.data,attempts:attemptsResult.data,events:eventsResult.data};
  }

  function classControls(data) {
    return `<div class="dashboard-controls"><label>Class<select data-class-filter>${data.classes.map(room=>
      `<option value="${room.id}" ${room.id===data.room?.id ? "selected" : ""}>${escapeHtml(room.name)}</option>`).join("")}</select></label>
      ${data.room ? `<span class="class-code">Join code <strong>${escapeHtml(data.room.join_code)}</strong></span><button class="btn light" data-account-action="copy-code" data-code="${escapeHtml(data.room.join_code)}">Copy code</button>` : ""}
      <button class="btn light" data-account-action="refresh-dashboard">Refresh</button></div>`;
  }

  function roster(data) {
    const summaries = data.students.map(student => studentSummary(student,data.attempts.filter(row=>row.student_id===student.id)));
    const answered = summaries.reduce((sum,row)=>sum+row.answered,0);
    const correct = summaries.reduce((sum,row)=>sum+row.correct,0);
    return `<div class="overview teacher-overview">
      <div class="metric"><strong>${data.students.length}</strong> students</div>
      <div class="metric"><strong>${summaries.reduce((sum,row)=>sum+row.completed,0)}</strong> activities completed</div>
      <div class="metric"><strong>${percent(correct,answered)}</strong> class accuracy</div>
    </div>${data.students.length ? `<div class="table-wrap"><table class="metrics-table"><thead><tr><th>Student</th><th>Practice estimate</th><th>Current level</th><th>Level passage progress</th><th>Accuracy</th><th>Completed</th><th>Last active</th></tr></thead><tbody>${summaries.map(row=>
      `<tr><td><button class="student-link" data-account-action="student-detail" data-student-id="${row.student.id}">${escapeHtml(row.student.display_name)}</button><small>Grade ${row.student.grade_level ?? data.room.grade_level ?? "—"}</small></td>
      <td>${row.estimate.score ? row.estimate.score+" · L"+row.estimate.level : "—"}<small>${escapeHtml(row.estimate.label)}</small></td><td>${row.level ? "Level "+row.level : "Not started"}</td><td>${row.level ? row.levelComplete+" of 30 sets" : "—"}</td>
      <td>${percent(row.correct,row.answered)}</td><td>${row.completed}</td><td>${formatDate(row.latest?.updated_at)}</td></tr>`).join("")}</tbody></table></div>` :
      `<div class="panel empty-state"><h2>No students yet</h2><p>Give students the class code above. After they join, only this class’s teacher account can view their progress.</p></div>`}`;
  }

  function studentDetail(data, student) {
    const attempts = data.attempts.filter(row=>row.student_id===student.id);
    const events = data.events.filter(row=>row.student_id===student.id);
    const summary = studentSummary(student,attempts);
    const standards = standardSummary(attempts,events);
    const levelCells = Array.from({length:6},(_,index)=>{
      const level=index+1, rows=attempts.filter(row=>row.activity_stage===level && row.activity_id.startsWith("level-set-"));
      const done=rows.filter(row=>row.completed).length;
      return `<div class="level-cell ${summary.level===level ? "current" : ""}"><span>Level ${level}</span><strong>${done}/30</strong><small>sets complete</small></div>`;
    }).join("");
    const standardRows = Object.entries(standards).sort(([a],[b])=>a.localeCompare(b)).map(([code,result])=>{
      const shortCode=code.split(".").slice(2).join("."), [label,tone]=mastery(result);
      const trend=result.trend===null ? "Not enough history" : result.trend===0 ? "No change" : (result.trend>0 ? "+" : "")+result.trend+" points";
      return `<tr><td><strong>${escapeHtml(code)}</strong><small>${escapeHtml(standardNames[shortCode] ?? shortCode)}</small></td><td>${result.correct}/${result.answered}</td><td>${percent(result.correct,result.answered)}</td><td><span class="mastery ${tone}">${label}</span></td><td>${trend}</td></tr>`;
    }).join("");
    const studentGrade=summary.grade;
    return `<button class="btn light" data-account-action="back-roster">← Back to roster</button>
      <div class="student-heading"><div><p class="eyebrow">Grade ${student.grade_level ?? data.room.grade_level ?? "—"}</p><h2>${escapeHtml(student.display_name)}</h2></div>
      <div class="overview"><div class="metric"><strong>${summary.estimate.score ?? "—"}</strong> practice estimate</div><div class="metric"><strong>${summary.estimate.level ? "Level "+summary.estimate.level : "—"}</strong> ${escapeHtml(summary.estimate.label)}</div><div class="metric"><strong>${percent(summary.correct,summary.answered)}</strong> accuracy</div><div class="metric"><strong>${summary.completed}</strong> completed</div></div></div>
      <section class="panel dashboard-section"><h2>FAST-style practice progression</h2><p class="muted">Reading Lab maps cumulative practice accuracy to Florida’s published Grade ${studentGrade} ELA Reading score bands. This is a formative estimate—not an official or predictive FAST score—and becomes more useful as the student answers more questions.</p>${practiceGraph(events,studentGrade)}</section>
      <section class="panel dashboard-section"><h2>Level progression</h2><p class="muted">Completed Reading Lab passage sets by practice level.</p><div class="level-track">${levelCells}</div></section>
      <section class="panel dashboard-section"><h2>Florida B.E.S.T. benchmark progress</h2><p class="muted">Practice indicators based on questions answered in Reading Lab; these are not official FAST achievement levels.</p>
      ${standardRows ? `<div class="table-wrap"><table class="metrics-table"><thead><tr><th>Benchmark</th><th>Correct</th><th>Accuracy</th><th>Practice indicator</th><th>Recent trend</th></tr></thead><tbody>${standardRows}</tbody></table></div>` : `<p>No benchmark evidence yet.</p>`}</section>
      <section class="panel dashboard-section"><h2>Passages and questions</h2>${attempts.length ? `<div class="table-wrap"><table class="metrics-table"><thead><tr><th>Activity</th><th>Level</th><th>Questions</th><th>Accuracy</th><th>Status</th><th>Last active</th></tr></thead><tbody>${attempts.map(row=>
      `<tr><td>${escapeHtml(row.activity_title)}<small>Grade ${row.grade}</small></td><td>${row.activity_stage ? "Level "+row.activity_stage : "—"}</td><td>${row.questions_answered}/${row.questions_total}</td><td>${percent(row.questions_correct,row.questions_answered)}</td><td>${row.completed ? "Complete" : "In progress"}</td><td>${formatDate(row.updated_at)}</td></tr>`).join("")}</tbody></table></div>` : `<p>No activities started.</p>`}</section>`;
  }

  async function renderTeacher(target) {
    if (state.profile?.role !== "teacher") {
      target.innerHTML = page("Teacher access required", `<div class="panel"><p>This dashboard is available only to verified teacher accounts.</p><a class="btn" href="#account">Go to account</a></div>`);
      return;
    }
    target.innerHTML = page("Teacher dashboard", `<div class="panel"><p>Loading secure class metrics…</p></div>`, "Florida B.E.S.T. progress");
    try {
      const data = await dashboardData();
      const selected = data.students.find(student=>student.id===state.dashboardStudentId);
      const create = `<details class="panel create-class"><summary>Create a class</summary><form class="inline-form" data-account-form="create-class"><label>Class name<input name="name" minlength="2" maxlength="80" required></label><label>Grade<select name="grade_level"><option value="">Grades 9–10</option><option value="9">Grade 9</option><option value="10">Grade 10</option></select></label><button class="btn" type="submit">Create class</button><p class="notice" data-form-status role="status"></p></form></details>`;
      target.innerHTML = page("Teacher dashboard", `${data.classes.length ? classControls(data) : ""}${selected ? studentDetail(data,selected) : data.room ? roster(data) : `<div class="panel empty-state"><h2>Create your first class</h2><p>Each class receives a private join code. Students create their own account, enter the code, and then appear in your roster.</p></div>`}${create}<p><a href="#account">Account and sign out</a></p>`, "Florida B.E.S.T. progress");
    } catch (error) {
      target.innerHTML = page("Teacher dashboard", `<div class="panel"><p class="notice">${escapeHtml(messageFrom(error))}</p><button class="btn" data-account-action="refresh-dashboard">Try again</button></div>`, "Florida B.E.S.T. progress");
    }
  }

  function render(screen,target) {
    state.flash = state.flash || "";
    if (!configured()) { renderUnconfigured(target); return; }
    if (!state.ready) { target.innerHTML = page("Loading account", `<div class="panel"><p>Checking your secure session…</p></div>`); return; }
    if (!state.session) { target.innerHTML = page("Sign in or create an account", authForms()); return; }
    if (screen === "teacher") renderTeacher(target); else accountBody(target);
  }

  async function start(options) {
    state.options = options;
    setupFormListeners();
    if (!configured() || !window.supabase?.createClient) {
      state.ready = true; setHeader(); options.refresh(); return;
    }
    state.client = window.supabase.createClient(config.supabaseUrl,config.supabaseAnonKey,{
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}
    });
    const {data,error} = await state.client.auth.getSession();
    if (error) state.flash = messageFrom(error);
    try { await loadAccount(data?.session ?? null); }
    catch (loadError) { state.flash = messageFrom(loadError); }
    state.ready = true;
    options.refresh();
    state.client.auth.onAuthStateChange((_event,session) => {
      setTimeout(async () => {
        try { await loadAccount(session); }
        catch (authError) { state.flash = messageFrom(authError); }
        state.ready = true; options.refresh();
      },0);
    });
    window.addEventListener("beforeunload",flushProgress);
  }

  window.ReadingLabBackend = {start,render,record,flushProgress,standardNames};
})();
