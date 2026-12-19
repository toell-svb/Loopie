// Service Worker Registrierung und Update-Banner Logik
        if (!window.LOOPIE_PREVIEW && 'serviceWorker' in navigator) {
            navigator.serviceWorker.register('./sw.js').then((reg) => {
                if (reg.waiting) { showUpdateBanner(reg.waiting); }
                reg.addEventListener('updatefound', () => {
                    const newWorker = reg.installing;
                    newWorker.addEventListener('statechange', () => {
                        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                            showUpdateBanner(newWorker);
                        }
                    });
                });
            });

            let refreshing = false;
            navigator.serviceWorker.addEventListener('controllerchange', () => {
                if (!refreshing) {
                    window.location.reload();
                    refreshing = true;
                }
            });
        }

        function showUpdateBanner(worker) {
            const banner = document.getElementById('update-banner');
            const button = document.getElementById('reload-btn');
            banner.style.display = 'flex';
            button.addEventListener('click', () => {
                worker.postMessage('skipWaiting');
            });
        }

        // ================= WÖCHENTLICHES CHECK-IN (REMINDER) =================
        function checkAndShowNotification() {
            const lastCheckInStr = localStorage.getItem(loopieStorageKey('loopieLastCheckIn'));
            const now = new Date().getTime();
            const oneWeek = 7 * 24 * 60 * 60 * 1000;
            if (!lastCheckInStr || (now - Number(lastCheckInStr) > oneWeek)) {
                const reminder = document.getElementById('weekly-checkin-reminder');
                if (reminder) reminder.hidden = false;
                localStorage.setItem(loopieStorageKey('loopieLastCheckIn'), now.toString());
            }
        }

        function dismissCheckInReminder() {
            const reminder = document.getElementById('weekly-checkin-reminder');
            if (reminder) reminder.hidden = true;
        }

        // Gerätelokale Erinnerungen laufen, solange Loopie geöffnet ist.
        // Für Web Push bei geschlossener App wäre ein Push-Server erforderlich.
        let habitReminderTimer = null;
        const DEFAULT_REMINDER_TIMES = ['09:00','13:00','17:00','20:00','21:30'];

        function normalizeReminderSettings() {
            const raw = appData.settings.reminders && typeof appData.settings.reminders === 'object' ? appData.settings.reminders : {};
            const frequency = Math.max(1, Math.min(5, parseInt(raw.frequency, 10) || 1));
            const times = Array.isArray(raw.times) ? raw.times.slice(0, 5) : [];
            while (times.length < frequency) times.push(DEFAULT_REMINDER_TIMES[times.length]);
            appData.settings.reminders = {
                enabled: !!raw.enabled,
                frequency,
                times: times.slice(0, frequency).map((value, index) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : DEFAULT_REMINDER_TIMES[index]),
                sent: raw.sent && typeof raw.sent === 'object' ? raw.sent : {}
            };
        }

        function getReminderSupportMessage() {
            if (!window.isSecureContext || !('serviceWorker' in navigator) || !('Notification' in window)) {
                return 'Dieser Browser unterstützt hier keine Handy-Benachrichtigungen. Öffne Loopie über HTTPS und installiere es bei iOS über Safari auf dem Home-Bildschirm.';
            }
            if (Notification.permission === 'denied') return 'Benachrichtigungen sind im Browser blockiert. Erlaube sie in den Website-Einstellungen.';
            if (appData.settings.reminders.enabled && Notification.permission === 'granted') {
                return `Aktiv · ${appData.settings.reminders.frequency} Erinnerungen pro Tag. Loopie muss geöffnet bleiben; im Hintergrund kann sich die Uhrzeit verzögern.`;
            }
            if (Notification.permission === 'granted') return 'Freigegeben, derzeit ausgeschaltet. Du kannst den Plan jederzeit aktivieren.';
            return 'Noch ausgeschaltet. Beim Aktivieren fragt dein Gerät einmal nach der Benachrichtigungsfreigabe.';
        }

        function renderReminderSettings() {
            normalizeReminderSettings();
            const frequency = document.getElementById('reminder-frequency');
            const times = document.getElementById('reminder-times');
            const status = document.getElementById('reminder-settings-status');
            const enableButton = document.querySelector('.notification-settings button[onclick="enableHabitReminders()"]');
            if (frequency) frequency.value = String(appData.settings.reminders.frequency);
            if (times) times.innerHTML = appData.settings.reminders.times.map((time, index) => `<label class="reminder-time-field"><span>Erinnerung ${index + 1}</span><input type="time" value="${time}" aria-label="Uhrzeit für Erinnerung ${index + 1}" onchange="saveReminderTime(${index}, this.value)"></label>`).join('');
            if (status) status.textContent = getReminderSupportMessage();
            if (enableButton) enableButton.textContent = appData.settings.reminders.enabled ? 'Erinnerungen sind aktiviert' : 'Benachrichtigungen aktivieren';
        }

        function setReminderFrequency(value) {
            const settings = appData.settings.reminders;
            const nextFrequency = Math.max(1, Math.min(5, parseInt(value, 10) || 1));
            while (settings.times.length < nextFrequency) settings.times.push(DEFAULT_REMINDER_TIMES[settings.times.length]);
            settings.frequency = nextFrequency;
            settings.times = settings.times.slice(0, nextFrequency);
            save();
            renderReminderSettings();
        }

        function saveReminderTime(index, value) {
            if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return;
            appData.settings.reminders.times[index] = value;
            save();
        }

        async function enableHabitReminders() {
            if (!window.isSecureContext || !('serviceWorker' in navigator) || !('Notification' in window)) {
                renderReminderSettings();
                return;
            }
            let permission = Notification.permission;
            if (permission === 'default') permission = await Notification.requestPermission();
            appData.settings.reminders.enabled = permission === 'granted';
            save();
            renderReminderSettings();
            if (appData.settings.reminders.enabled) checkScheduledHabitReminders();
        }

        function disableHabitReminders() {
            appData.settings.reminders.enabled = false;
            save();
            renderReminderSettings();
        }

        async function checkScheduledHabitReminders() {
            const settings = appData.settings?.reminders;
            if (!settings?.enabled || !('Notification' in window) || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return;
            const now = new Date();
            const minuteNow = now.getHours() * 60 + now.getMinutes();
            const today = getLogicalDateStr();
            const remaining = appData.habits.filter(h => {
                if (h.mode === 'flex') {
                    const progress = getWeeklyHabitProgress(h, today);
                    return progress.done < progress.target;
                }
                return isHabitScheduledOn(h, today) && getHabitStatus(h, today) !== true;
            });
            const registration = await navigator.serviceWorker.ready;
            for (const time of settings.times.slice(0, settings.frequency)) {
                const match = /^(\d{2}):(\d{2})$/.exec(time);
                if (!match) continue;
                const delta = minuteNow - (Number(match[1]) * 60 + Number(match[2]));
                if (delta < 0 || delta > 15) continue;
                const key = `${today}:${time}`;
                if (settings.sent[key]) continue;
                settings.sent[key] = true;
                save();
                if (!remaining.length || !registration.showNotification) continue;
                const count = remaining.length;
                await registration.showNotification('Kleiner Loopie-Check-in', {
                    body: `${count} ${count === 1 ? 'Routine ist' : 'Routinen sind'} noch offen. Ein kleiner Schritt zählt.`,
                    icon: './icon-192.png',
                    badge: './icon-192.png',
                    tag: `loopie-routine-${key}`,
                    data: { url: './' }
                });
            }
            const cutoff = formatDateLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 14));
            Object.keys(settings.sent).forEach(key => { if (key.slice(0, 10) < cutoff) delete settings.sent[key]; });
        }

        function startHabitReminderScheduler() {
            if (habitReminderTimer) clearInterval(habitReminderTimer);
            habitReminderTimer = setInterval(checkScheduledHabitReminders, 30000);
            document.addEventListener('visibilitychange', checkScheduledHabitReminders);
        }

        // ================= DATA & INIT =================
        let appData = { habits: [], history: {}, dayClosures: {}, weight: [], emotes: [], jokers: 0, streak: 0, bestStreak: 0, xp: 0, level: 1, settings: { resetTime: 3, theme: 'theme-light-clean', weightGoal: { mode: 'maintain', target: '' }, weightChart: { mode: 'lastN', limit: 10, month: '', year: '' }, calories: { dailyGoal: 2200, macrosEnabled: false, perfectDayRequired: false, overlayWeight: false, goalMode: 'maintain', macroGoalMode: 'grams', proteinGoal: 0, carbsGoal: 0, fatGoal: 0, proteinPct: 30, carbsPct: 40, fatPct: 30, perfectTolerance: 100, weekendBudgetEnabled: false, weekdayGoal: 2200, weekendGoal: 2200, favorites: [], profile: { sex: 'female', age: 30, height: 170, weight: 70, activity: 1.375 } } }, calories: { entries: [], xpAwardedDates: {}, foodDatabase: [] } };
        const colorPalette = ["#3b82f6", "#10b981", "#8b5cf6", "#f59e0b", "#ec4899", "#ef4444", "#00f0b5", "#00a8ff", "#9d4edd", "#4ecdc4", "#ffe66d", "#1a8fe3", "#fb8500", "#2a9d8f", "#e76f51", "#b5179e", "#72efdd", "#ccff33", "#ffccd5", "#95a5a6"];
        const emotePool = ['🦄','🍕','🚀','👑','💎','👻','👽','🤖','💩','🍔','🍟','🍩','🍺','🎸','🕹️','🎲','🧩','🏆','🔥','⚡','🌈','🍀','🍄','🦖','🐉','🐙','🐼','🦊','🐵','🐧','🦉','🦇','🦈','🐊','🌵','🌻','🍉','🍒','🍓','🥑','🥨','🌮','🍣','🍭','🍿','🛹','🛸','👽','🚁','⛺','🧭'];
        
        let selectedColor = colorPalette[0];
        let calendarTimeframe = 'Woche';
        let calOffset = 0;
        let selectedFusionEmotes = [];
        let selectedHabitDays = new Set([0,1,2,3,4,5,6]);
        let localTransferPeer=null, localTransferRole=null, localTransferChannel=null;
        let transferChunkBuffer=null, transferExpectedChunks=0, pendingTransferData=null;

        function refreshHabitDayPicker(){
            document.querySelectorAll('#habit-weekday-picker [data-weekday]').forEach(button=>{
                const day=Number(button.dataset.weekday), active=selectedHabitDays.has(day);
                button.classList.toggle('selected',active);
                button.setAttribute('aria-pressed',String(active));
                button.disabled=active && selectedHabitDays.size===1;
            });
        }
        function toggleHabitDay(day){
            if(selectedHabitDays.has(day)) selectedHabitDays.delete(day); else selectedHabitDays.add(day);
            refreshHabitDayPicker();
        }
        function initHabitDayPicker(){
            document.querySelectorAll('#habit-weekday-picker [data-weekday]').forEach(button=>button.addEventListener('click',()=>toggleHabitDay(Number(button.dataset.weekday))));
            refreshHabitDayPicker();
        }

        window.onload = function() {
            if(localStorage.getItem(loopieStorageKey('coreHabitDataPro'))) {
                let loaded = JSON.parse(localStorage.getItem(loopieStorageKey('coreHabitDataPro')));
                Object.keys(loaded.history).forEach(date => {
                    if(Array.isArray(loaded.history[date])) {
                        let newDay = {};
                        loaded.history[date].forEach(id => { newDay[id] = { done: true, val: 0, joker: false }; });
                        loaded.history[date] = newDay;
                    }
                });
                if(loaded.habits) {
                    loaded.habits.forEach(h => {
                        if(!h.createdAt) h.createdAt = '2020-01-01'; 
                        if(h.mode === 'counter' && !h.target) h.target = 1;
                        if(h.mode === 'quit') normalizeQuitHabit(h);
                    });
                }
                appData = { ...appData, ...loaded };
                if(!Array.isArray(appData.habits)) appData.habits=[];
                appData.habits.forEach(h => { if(h.mode==='quit') normalizeQuitHabit(h); });
                if(!appData.emotes) appData.emotes = [];
                if(!appData.jokers) appData.jokers = 0;
                if(!appData.weight) appData.weight = [];
                if(!Number.isFinite(Number(appData.bestStreak))) appData.bestStreak = 0;
                if(!Number.isFinite(Number(appData.streak))) appData.streak = 0;
                if(!appData.dayClosures || typeof appData.dayClosures !== 'object') appData.dayClosures = {};
            }

            if(!appData.dayClosures || typeof appData.dayClosures !== 'object') appData.dayClosures = {};
            syncLevelFromXp();

            // Abwärtskompatibel: ältere Speicherstände bekommen die neuen
            // Graph-Einstellungen, ohne bestehende Daten zu verändern.
            if(!appData.settings) appData.settings = {};
            normalizeReminderSettings();
            if(!appData.settings.weightGoal || typeof appData.settings.weightGoal!=='object') appData.settings.weightGoal={mode:'maintain',target:''};
            if(!['lose','maintain','gain'].includes(appData.settings.weightGoal.mode)) appData.settings.weightGoal.mode='maintain';
            if(!Number.isFinite(Number(appData.settings.weightGoal.target)) || Number(appData.settings.weightGoal.target)<=0) appData.settings.weightGoal.target='';
            if(!appData.settings.weightChart) appData.settings.weightChart = { mode: 'lastN', limit: 10, month: '', year: '' };
            if(!appData.settings.weightChart.mode) appData.settings.weightChart.mode = 'lastN';
            if(!Number.isFinite(Number(appData.settings.weightChart.limit)) || Number(appData.settings.weightChart.limit) < 1) appData.settings.weightChart.limit = 10;
            if(!appData.settings.weightChart.month) appData.settings.weightChart.month = '';
            if(!appData.settings.weightChart.year) appData.settings.weightChart.year = '';
            if(!appData.settings.calories) appData.settings.calories = {};
            const calDefaults={dailyGoal:2200,macrosEnabled:false,perfectDayRequired:false,overlayWeight:false,goalMode:'maintain',macroGoalMode:'grams',proteinGoal:0,carbsGoal:0,fatGoal:0,proteinPct:30,carbsPct:40,fatPct:30,perfectTolerance:100,weekendBudgetEnabled:false,weekdayGoal:2200,weekendGoal:2200,favorites:[],profile:{sex:'female',age:30,height:170,weight:70,activity:1.375}};
            appData.settings.calories={...calDefaults,...appData.settings.calories,profile:{...calDefaults.profile,...(appData.settings.calories.profile||{})}};
            if(!Number.isFinite(Number(appData.settings.calories.dailyGoal)) || Number(appData.settings.calories.dailyGoal)<500) appData.settings.calories.dailyGoal=2200;
            if(!appData.calories || typeof appData.calories!=='object') appData.calories={entries:[],xpAwardedDates:{},foodDatabase:[]};
            if(!Array.isArray(appData.calories.entries)) appData.calories.entries=[];
            if(!Array.isArray(appData.calories.foodDatabase)) appData.calories.foodDatabase=[];
            if(!appData.calories.xpAwardedDates || typeof appData.calories.xpAwardedDates!=='object') appData.calories.xpAwardedDates={};
            // Legacy support: { target, logs: {date:[...]}, foodDatabase:[...] }
            if(!appData.calories.entries.length && appData.calories.logs && typeof appData.calories.logs==='object'){
                Object.entries(appData.calories.logs).forEach(([date,arr])=>{(Array.isArray(arr)?arr:[]).forEach(e=>appData.calories.entries.push({...e,dateKey:e.dateKey||date,calories:Number(e.calories??e.kcal)||0,meal:e.meal||e.category||'snacks',name:e.name||'Eintrag'}));});
            }
            if(Array.isArray(appData.calories.foodDatabase)) appData.calories.foodDatabase=appData.calories.foodDatabase.filter(f=>f&&f.name&&Number(f.kcal??f.calories)>0).map(f=>({...f,kcal:Number(f.kcal??f.calories),protein:Number(f.protein)||0,carbs:Number(f.carbs)||0,fat:Number(f.fat)||0}));
            appData.calories.entries=appData.calories.entries.filter(e=>e&&Number(e.calories??e.kcal)>0).map(e=>({...e,calories:Number(e.calories??e.kcal),dateKey:e.dateKey||getLogicalDateStr(),meal:e.meal||e.category||'snacks',name:e.name||'Eintrag',protein:Number(e.protein)||0,carbs:Number(e.carbs)||0,fat:Number(e.fat)||0}));
            loadCalorieMirror(); ensureCalorieData(); syncCalorieMirror();
            initializeWeightChartFilters();
            
            document.getElementById('today-date').innerText = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'short' });
            document.getElementById('setting-reset-time').value = appData.settings.resetTime;
            document.getElementById('setting-calorie-goal').value = appData.settings.calories.dailyGoal;
            document.getElementById('setting-calorie-macros').checked = !!appData.settings.calories.macrosEnabled;
            document.getElementById('setting-calorie-perfect').checked = !!appData.settings.calories.perfectDayRequired;
            document.getElementById('setting-calorie-overlay').checked = !!appData.settings.calories.overlayWeight;
            document.getElementById('weight-calorie-overlay-toggle').checked = !!appData.settings.calories.overlayWeight;
            document.getElementById('weight-goal-mode').value=appData.settings.weightGoal.mode;
            document.getElementById('weight-goal-target').value=appData.settings.weightGoal.target||'';
            calorieSelectedDate=getLogicalDateStr(); ensureCalorieData();
            initHabitDayPicker();
            
            if(document.getElementById('setting-theme').querySelector(`option[value="${appData.settings.theme}"]`)) {
                document.getElementById('setting-theme').value = appData.settings.theme;
            } else {
                appData.settings.theme = 'theme-light-clean';
                document.getElementById('setting-theme').value = 'theme-light-clean';
            }
            applyThemeSetting();

            setupColorPicker(); 
            setupCustomColorPickers();
            renderReminderSettings();
            checkDayReset(); 
            updateCalDropdown();
            renderAll();
            updateQuitTimers();
            if(window.__quitTimerInterval) clearInterval(window.__quitTimerInterval);
            window.__quitTimerInterval=setInterval(updateQuitTimers,1000);
            checkAndShowNotification(); // Reminder-Prüfung nach dem Laden ausführen
            startHabitReminderScheduler();
        }

        function save() {
            if(appData.rpg && window.LoopieRpgCore) {
                appData.rpg=window.LoopieRpgCore.normalize(appData.rpg);
                window.LoopieRpgCore.reconcile(appData.rpg,appData.rpg.world,appData.level);
            }
            localStorage.setItem(loopieStorageKey('coreHabitDataPro'), JSON.stringify(appData));
            if(appData.rpg && window.updateLoopieRpgBadge) window.updateLoopieRpgBadge();
            const status=document.getElementById('autosave-status');
            if(status) status.textContent=`Automatisch auf diesem Gerät gespeichert · ${new Date().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})}`;
        }

        // ================= LOOPIE RPG LEVEL SYSTEM (1–1000) =================
        const LOOPIE_MAX_LEVEL = 1000;
        const LOOPIE_RANKS = [
            'Anfänger','Novize','Routiner','Adept','Schüler','Kämpfer','Wächter','Spezialist','Profi','Elite',
            'Meister','Großmeister','Champion','Titan','Legende','Mythos','Apex','Unaufhaltsam','Transzendent','Grandmaster'
        ];
        const LOOPIE_RANK_SUBS = ['I','II','III','IV','V'];
        const LOOPIE_XP_TABLE = [0];
        for(let lvl=1; lvl<LOOPIE_MAX_LEVEL; lvl++) {
            LOOPIE_XP_TABLE[lvl] = LOOPIE_XP_TABLE[lvl-1] + Math.round(40 + Math.pow(lvl, 0.8));
        }
        const LOOPIE_MAX_XP = LOOPIE_XP_TABLE[LOOPIE_MAX_LEVEL-1];

        function xpForNextLevel(level){
            if(level>=LOOPIE_MAX_LEVEL) return 0;
            return Math.round(40 + Math.pow(level,0.8));
        }
        function getLevelFromXp(xp){
            const value=Math.max(0,Math.min(LOOPIE_MAX_XP,Number(xp)||0));
            let lo=1, hi=LOOPIE_MAX_LEVEL;
            while(lo<hi){
                const mid=Math.ceil((lo+hi)/2);
                if(LOOPIE_XP_TABLE[mid-1] <= value) lo=mid; else hi=mid-1;
            }
            return lo;
        }
        function getLevelProgress(xp){
            const level=getLevelFromXp(xp);
            if(level>=LOOPIE_MAX_LEVEL) return {level, current:0, needed:0, pct:100, total:LOOPIE_MAX_XP};
            const start=LOOPIE_XP_TABLE[level-1];
            const needed=xpForNextLevel(level);
            const current=Math.max(0,(Number(xp)||0)-start);
            return {level,current,needed,pct:Math.max(0,Math.min(100,(current/needed)*100)),total:LOOPIE_MAX_XP};
        }
        function getRankInfo(level){
            const safe=Math.max(1,Math.min(LOOPIE_MAX_LEVEL,Number(level)||1));
            const tier=Math.min(LOOPIE_RANKS.length-1,Math.floor((safe-1)/50));
            const sub=Math.floor(((safe-1)%50)/10);
            return {name:LOOPIE_RANKS[tier], sub:LOOPIE_RANK_SUBS[sub], label:`${LOOPIE_RANKS[tier]} ${LOOPIE_RANK_SUBS[sub]}`, tier, sub};
        }
        function syncLevelFromXp(){
            appData.xp=Math.max(0,Math.min(LOOPIE_MAX_XP,Number(appData.xp)||0));
            appData.level=getLevelFromXp(appData.xp);
            return appData.level;
        }
        function awardXP(amount){
            const beforeLevel=getLevelFromXp(appData.xp);
            const value=Math.max(0,Number(amount)||0);
            appData.xp=Math.min(LOOPIE_MAX_XP,Math.max(0,Number(appData.xp)||0)+value);
            syncLevelFromXp();
            const afterLevel=appData.level;
            if(afterLevel>beforeLevel){
                const rankBefore=getRankInfo(beforeLevel);
                const rankAfter=getRankInfo(afterLevel);
                setTimeout(()=>{
                    showMilestoneToast(`⬆️ Level ${afterLevel}`, rankBefore.label!==rankAfter.label ? `${rankAfter.label} erreicht! +${afterLevel-beforeLevel} Level` : `Stufe ${afterLevel} erreicht!`);
                    triggerConfetti();
                },100);
            }
            return afterLevel;
        }
        function removeXP(amount){
            appData.xp=Math.max(0,(Number(appData.xp)||0)-Math.max(0,Number(amount)||0));
            syncLevelFromXp();
        }

        // ================= TAGESABSCHLUSS & 24H-NACHTRAG =================
        function getLogicalDayStartTimestamp(dateStr){
            const boundary=Number(appData.settings?.resetTime ?? 3);
            const d=new Date(`${dateStr}T00:00:00`);
            if(Number.isNaN(d.getTime())) return NaN;
            d.setHours(boundary,0,0,0);
            return d.getTime();
        }
        function getDayLabel(dateStr){
            const d=new Date(`${dateStr}T12:00:00`);
            if(Number.isNaN(d.getTime())) return dateStr;
            const today=getLogicalDateStr();
            if(dateStr===today) return 'Heute';
            if(dateStr===shiftDateKey(today,-1)) return 'Gestern';
            return d.toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long'});
        }
        function getAutoLockTimestamp(dateStr){
            const start=getLogicalDayStartTimestamp(dateStr);
            return Number.isFinite(start)?start+(48*60*60*1000):NaN;
        }
        function isDayManuallyClosed(dateStr){ return !!appData.dayClosures?.[dateStr]; }
        function isDayAutoLocked(dateStr){
            const end=getAutoLockTimestamp(dateStr);
            return Number.isFinite(end) && Date.now()>=end;
        }
        function isDayLocked(dateStr){ return isDayManuallyClosed(dateStr) || isDayAutoLocked(dateStr); }
        function isDayEditable(dateStr){
            if(dateStr>getLogicalDateStr()) return false;
            return !isDayLocked(dateStr);
        }
        function getRetroDays(){
            const today=getLogicalDateStr();
            const candidates=[];
            for(let i=1;i<=3;i++){
                const d=shiftDateKey(today,-i);
                if(isDayEditable(d)) candidates.push(d);
            }
            return candidates;
        }
        function getDayCloseLabel(dateStr){
            if(isDayManuallyClosed(dateStr)) return 'Manuell abgeschlossen';
            const lock=getAutoLockTimestamp(dateStr);
            if(Number.isFinite(lock) && Date.now()<lock) return `Nachtrag bis ${new Date(lock).toLocaleString('de-DE',{weekday:'short',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}`;
            return 'Automatisch abgeschlossen';
        }
        function closeDay(dateStr=getLogicalDateStr()) {
            if(dateStr>getLogicalDateStr()) return;
            if(isDayLocked(dateStr)) return renderAll();
            const stats=getDailyGlobalStat(dateStr);
            const msg=stats && stats.done<stats.total
                ? `${getDayLabel(dateStr)} ist erst zu ${stats.done}/${stats.total} erledigt. Trotzdem abschließen? Danach sind Änderungen gesperrt.`
                : `${getDayLabel(dateStr)} jetzt abschließen? Danach sind Änderungen für diesen Tag gesperrt.`;
            if(!confirm(msg)) return;
            appData.dayClosures[dateStr]={closedAt:Date.now(),source:'manual'};
            save();
            renderAll();
        }
        function renderDayControl(){
            const box=document.getElementById('day-control-card');
            if(!box) return;
            const today=getLogicalDateStr();
            const closed=isDayLocked(today);
            const retro=getRetroDays();
            if(closed){
                box.innerHTML=`<div class="day-control-head"><div><div class="day-control-title">🌙 Tag abgeschlossen</div><div class="day-control-sub"><span class="day-control-closed">✓ ${escapeHtml(getDayCloseLabel(today))}</span> · Heute ist für Habit-Änderungen gesperrt.</div></div></div>`;
                return;
            }
            const auto=getAutoLockTimestamp(today);
            const autoText=Number.isFinite(auto)?`Wenn du ihn nicht abschließt, wird der Tag nach dem 24h-Nachtragsfenster automatisch gesperrt.`:'';
            box.innerHTML=`<div class="day-control-head"><div><div class="day-control-title">🌙 Tagesabschluss</div><div class="day-control-sub">Heute kannst du den Tag jederzeit bewusst abschließen. ${autoText}</div></div></div>
                <div class="day-control-actions"><button class="day-control-btn gold" onclick="closeDay()">🔒 Tag abschließen</button>${retro.length?`<button class="day-control-btn primary" onclick="openRetroModal('${retro[0]}')">↩️ ${retro.length>1?`${retro.length} Nachträge`:'Nachtrag öffnen'}</button>`:''}</div>`;
        }

        let activeRetroDate=null;
        function openRetroModal(dateStr){
            if(!isDayEditable(dateStr)) return alert('Dieser Tag ist bereits abgeschlossen.');
            activeRetroDate=dateStr;
            renderRetroModal();
            document.getElementById('retro-modal')?.classList.add('open');
        }
        function closeRetroModal(){ activeRetroDate=null; document.getElementById('retro-modal')?.classList.remove('open'); }
        function closeSelectedRetroDay(){ if(activeRetroDate) { const d=activeRetroDate; closeDay(d); if(isDayLocked(d)) closeRetroModal(); } }
        function renderRetroModal(){
            const dateStr=activeRetroDate;
            if(!dateStr) return;
            if(!isDayEditable(dateStr)){ closeRetroModal(); return; }
            const title=document.getElementById('retro-modal-date');
            const note=document.getElementById('retro-modal-note');
            const list=document.getElementById('retro-habit-list');
            if(title) title.textContent=`${getDayLabel(dateStr)} · ${new Date(`${dateStr}T12:00:00`).toLocaleDateString('de-DE')}`;
            const lock=getAutoLockTimestamp(dateStr);
            const remaining=Math.max(0,lock-Date.now());
            const hrs=Math.floor(remaining/3600000), mins=Math.floor((remaining%3600000)/60000);
            if(note) note.textContent=`Du kannst diesen Tag noch nachtragen. Verbleibend: ${hrs} Std. ${mins} Min. · Nachträge erhalten die normalen Habit-XP.`;
            if(list){
                list.innerHTML='';
                appData.habits.forEach(h=>{
                    if(h.mode==='quit') return;
                    if(!isHabitScheduledOn(h,dateStr)) return;
                    const stat=getHabitStatus(h,dateStr);
                    const task=appData.history[dateStr]?.[h.id];
                    const row=document.createElement('div'); row.className='retro-habit-row';
                    row.style.borderLeft=`4px solid ${h.color}`;
                    let meta=stat===true?'Erledigt':'Offen';
                    if(h.mode==='counter') meta=`${task?.val||0}/${h.target}`;
                    if(task?.joker) meta+=' · Joker';
                    row.innerHTML=`<div class="retro-habit-main"><div class="retro-habit-name">${escapeHtml(h.name)}</div><div class="retro-habit-meta">${escapeHtml(meta)}${h.mode==='negative'?' · Vermeiden':''}</div></div><button class="retro-habit-btn ${stat===true?'done':''}" onclick="toggleRetroHabit('${h.id}')">${stat===true?'✓ Erledigt':'Erledigen'}</button>`;
                    list.appendChild(row);
                });
                if(!appData.habits.filter(h=>h.mode!=='quit').length) list.innerHTML='<div class="retro-modal-note">Keine normalen Tages-Habits vorhanden.</div>';
            }
        }
        function toggleRetroHabit(id){
            if(!activeRetroDate || !isDayEditable(activeRetroDate)) return alert('Dieser Tag ist bereits abgeschlossen.');
            toggleHabitOnDate(id,activeRetroDate);
            renderRetroModal();
        }

        function toggleHabitOnDate(id,dateStr){
            const h=appData.habits.find(x=>x.id===id);
            if(!h || h.mode==='quit' || !isDayEditable(dateStr)) return;
            if(!appData.history[dateStr]) appData.history[dateStr]={};
            if(!appData.history[dateStr][id]) appData.history[dateStr][id]={done:false,val:0,joker:false};
            const task=appData.history[dateStr][id];
            const wasCompleted=getHabitStatus(h,dateStr);
            if(h.mode==='counter') {
                let step=1;
                if(h.target<=10) step=1; else if(h.target<=100) step=10; else if(h.target<=1000) step=100; else if(h.target<=10000) step=1000; else if(h.target<=100000) step=10000; else step=Math.pow(10,Math.max(0,Math.floor(Math.log10(h.target))-1));
                task.val=(task.val||0)+step; if(task.val>=h.target) task.done=true;
            } else { task.done=!task.done; task.joker=false; }
            const isCompletedNow=getHabitStatus(h,dateStr);
            if(!wasCompleted && isCompletedNow && h.mode!=='negative') {
                awardXP(15);
                if(Math.random()<0.25 && appData.emotes.length<20){ const e=emotePool[Math.floor(Math.random()*emotePool.length)]; appData.emotes.push(e); task.earnedEmote=e; showEmoteModal(e); }
            } else if(wasCompleted && !isCompletedNow && h.mode!=='negative') {
                removeXP(15);
                if(task.earnedEmote){ const idx=appData.emotes.lastIndexOf(task.earnedEmote); if(idx>-1) appData.emotes.splice(idx,1); selectedFusionEmotes=[]; delete task.earnedEmote; }
            }
            save(); recalcStreaks(); renderAll();
        }

        function formatDateLocal(dateObj) {
            const year = dateObj.getFullYear();
            const month = String(dateObj.getMonth() + 1).padStart(2, '0');
            const day = String(dateObj.getDate()).padStart(2, '0');
            return `${year}-${month}-${day}`;
        }

        function getLogicalDateStr(offsetDays = 0) {
            const now = new Date();
            if(offsetDays !== 0) now.setDate(now.getDate() - offsetDays);
            
            const boundary = appData.settings?.resetTime || 3;
            if (now.getHours() < boundary) now.setDate(now.getDate() - 1);
            return formatDateLocal(now);
        }

        function checkDayReset() {
            const todayStr = getLogicalDateStr();
            if (!appData.history[todayStr]) { appData.history[todayStr] = {}; save(); }
        }

        function switchView(viewId) {
            document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
            const target = document.getElementById(`view-${viewId}`);
            if(!target) return;
            target.classList.add('active');
            document.querySelectorAll('.mobile-nav-btn[data-view]').forEach(button=>button.classList.toggle('active',button.dataset.view===viewId));
            window.scrollTo({top:0,behavior:'smooth'});
            if(viewId === 'calendar') updateCalDropdown();
            if(viewId === 'calories') renderCaloriesTab();
            renderAll();
        }

        function toggleDrawer(force) {
            const drawer=document.getElementById('side-drawer'), backdrop=document.getElementById('drawer-backdrop');
            if(!drawer || !backdrop) return;
            const open = typeof force === 'boolean' ? force : !drawer.classList.contains('open');
            drawer.classList.toggle('open', open); backdrop.classList.toggle('open', open);
            document.body.style.overflow = open ? 'hidden' : '';
        }
        function drawerNavigate(viewId) { toggleDrawer(false); setTimeout(()=>switchView(viewId),30); }
        function cycleTheme() {
            const themes=['theme-dark-classic','theme-light-clean','theme-nordic-frost'];
            const current=appData.settings.theme || themes[0];
            const next=themes[(themes.indexOf(current)+1)%themes.length];
            document.getElementById('setting-theme').value=next;
            applyThemeSetting();
            toggleDrawer(false);
        }

        // ================= HABIT CREATION, RENAMING & LOGIC =================
        function setupColorPicker() {
            const picker = document.getElementById('color-picker-grid');
            picker.innerHTML = '';
            colorPalette.forEach((c, idx) => {
                const dot = document.createElement('div');
                dot.className = `color-dot ${idx===0?'active':''}`; dot.style.backgroundColor = c;
                dot.onclick = () => { document.querySelectorAll('#color-picker-grid .color-dot').forEach(d => d.classList.remove('active')); dot.classList.add('active'); selectedColor = c; };
                picker.appendChild(dot);
            });
        }

        function toggleFormInputs() {
            const mode = document.getElementById('habit-mode').value;
            const targetBox = document.getElementById('target-box');
            const targetLabel = document.getElementById('target-label');
            const quitConfig = document.getElementById('quit-config');
            const scheduleBox=document.getElementById('habit-schedule-control');
            if(scheduleBox) scheduleBox.style.display=(mode==='flex'||mode==='quit')?'none':'';
            if(quitConfig) quitConfig.classList.toggle('open', mode === 'quit');
            if (mode === 'counter') {
                targetBox.style.display = 'block';
                targetLabel.innerText = 'Zielwert (Menge):';
            } else if (mode === 'flex') {
                targetBox.style.display = 'block';
                targetLabel.innerText = 'Wochenziel (Häufigkeit):';
            } else {
                targetBox.style.display = 'none';
            }
            if(mode === 'quit') toggleQuitStartInput();
        }

        function toggleQuitStartInput(){
            const nowBox=document.getElementById('quit-start-now');
            const wrap=document.getElementById('quit-start-at-wrap');
            if(wrap) wrap.style.display=nowBox?.checked?'none':'block';
            const input=document.getElementById('quit-start-at');
            if(input && !input.value){
                const d=new Date(Date.now()-new Date().getTimezoneOffset()*60000);
                input.value=d.toISOString().slice(0,16);
            }
        }

        function createHabit() {
            const name = document.getElementById('habit-name').value.trim();
            const mode = document.getElementById('habit-mode').value;
            const target = parseInt(document.getElementById('habit-target').value) || 1;

            if(!name) return alert('Bitte gib einen Namen an!');
            const id='h_' + Date.now();
            const habit={
                id, name: name, color: selectedColor, mode: mode,
                target: (mode === 'counter' || mode === 'flex') ? target : 1,
                createdAt: getLogicalDateStr()
            };
            if(mode!=='flex'&&mode!=='quit') habit.scheduleDays=Array.from(selectedHabitDays);
            if(mode==='quit'){
                const startNow=document.getElementById('quit-start-now')?.checked;
                let startAt=startNow?Date.now():new Date(document.getElementById('quit-start-at')?.value||'').getTime();
                if(!Number.isFinite(startAt)) return alert('Bitte ein gültiges Startdatum und eine Uhrzeit wählen.');
                if(startAt>Date.now()) return alert('Der Startzeitpunkt darf nicht in der Zukunft liegen.');
                const why=document.getElementById('quit-why')?.value.trim()||'';
                habit.createdAt=formatDateLocal(new Date(startAt));
                habit.quit={version:1,startAt,bestSeconds:0,relapseLog:[],earnedMilestones:[],why};
            }
            appData.habits.push(habit);
            save();
            document.getElementById('habit-name').value = '';
            document.getElementById('habit-target').value = '1';
            document.getElementById('quit-why').value='';
            document.getElementById('quit-start-now').checked=true;
            selectedHabitDays=new Set([0,1,2,3,4,5,6]);
            refreshHabitDayPicker();
            toggleFormInputs();
            switchView('today');
        }

        function renameHabit(id) {
            const input = document.getElementById(`rename-input-${id}`);
            if(!input) return;
            const newName = input.value.trim();
            if(!newName) return alert("Bitte gib einen Namen ein!");
            const h = appData.habits.find(x => x.id === id);
            if(h) {
                h.name = newName;
                save(); renderAll(); updateCalDropdown();
                alert("Name erfolgreich geändert!");
            }
        }

        const QUIT_MILESTONES = [
            {seconds:24*60*60, label:'24 Stunden', short:'24h', icon:'🌱', xp:20},
            {seconds:3*24*60*60, label:'3 Tage', short:'3T', icon:'🥉', xp:30},
            {seconds:7*24*60*60, label:'1 Woche', short:'7T', icon:'🔥', xp:50},
            {seconds:30*24*60*60, label:'1 Monat', short:'30T', icon:'💎', xp:75},
            {seconds:100*24*60*60, label:'100 Tage', short:'100T', icon:'🏆', xp:100},
            {seconds:365*24*60*60, label:'1 Jahr', short:'1J', icon:'👑', xp:150}
        ];

        function normalizeQuitHabit(h){
            if(!h || h.mode!=='quit') return h;
            if(!h.quit || typeof h.quit!=='object') h.quit={};
            if(!Number.isFinite(Number(h.quit.startAt))){
                const parsed=new Date(h.createdAt||Date.now()).getTime();
                h.quit.startAt=Number.isFinite(parsed)?parsed:Date.now();
            }
            if(!Number.isFinite(Number(h.quit.bestSeconds)) || Number(h.quit.bestSeconds)<0) h.quit.bestSeconds=0;
            if(!Array.isArray(h.quit.relapseLog)) h.quit.relapseLog=[];
            if(!Array.isArray(h.quit.earnedMilestones)) h.quit.earnedMilestones=[];
            if(typeof h.quit.why!=='string') h.quit.why='';
            return h;
        }

        function getQuitElapsedSeconds(h, now=Date.now()){
            normalizeQuitHabit(h);
            return Math.max(0, Math.floor((now-Number(h.quit.startAt))/1000));
        }

        function formatQuitDuration(totalSeconds){
            const s=Math.max(0,Math.floor(Number(totalSeconds)||0));
            const days=Math.floor(s/86400);
            const hours=Math.floor((s%86400)/3600);
            const mins=Math.floor((s%3600)/60);
            const secs=s%60;
            return `${days} Tage, ${String(hours).padStart(2,'0')} Stunden, ${String(mins).padStart(2,'0')} Minuten, ${String(secs).padStart(2,'0')} Sekunden`;
        }

        function formatQuitCompact(totalSeconds){
            const s=Math.max(0,Math.floor(Number(totalSeconds)||0));
            const days=Math.floor(s/86400);
            const hours=Math.floor((s%86400)/3600);
            const mins=Math.floor((s%3600)/60);
            const secs=s%60;
            return `${days}T ${String(hours).padStart(2,'0')}:${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}`;
        }

        function getLogicalDateFromTimestamp(ts){
            const d=new Date(Number(ts));
            if(!Number.isFinite(d.getTime())) return '';
            const boundary=appData.settings?.resetTime||3;
            if(d.getHours()<boundary) d.setDate(d.getDate()-1);
            return formatDateLocal(d);
        }

        function getQuitDayStatus(h,dateStr){
            normalizeQuitHabit(h);
            const startDate=getLogicalDateFromTimestamp(h.quit.startAt);
            if(!startDate || dateStr<startDate || dateStr>getLogicalDateStr()) return null;
            const relapseToday=h.quit.relapseLog.some(r=>getLogicalDateFromTimestamp(r.at)===dateStr);
            return !relapseToday;
        }

        function getQuitNextMilestone(h){
            normalizeQuitHabit(h);
            const elapsed=getQuitElapsedSeconds(h);
            return QUIT_MILESTONES.find(m=>elapsed<m.seconds)||null;
        }

        function checkQuitMilestones(h, silent=false){
            if(!h || h.mode!=='quit') return;
            normalizeQuitHabit(h);
            const elapsed=getQuitElapsedSeconds(h);
            let changed=false;
            QUIT_MILESTONES.forEach(m=>{
                if(elapsed>=m.seconds && !h.quit.earnedMilestones.includes(m.seconds)){
                    h.quit.earnedMilestones.push(m.seconds);
                    awardXP(m.xp);
                    changed=true;
                    if(!silent){
                        setTimeout(()=>{showMilestoneToast(`${m.icon} ${m.label}`,`${h.name}: ${m.label} erreicht – +${m.xp} XP und Trophäe dauerhaft gesammelt!`); triggerConfetti();},120);
                    }
                }
            });
            if(changed){
                syncLevelFromXp();
                save();
            }
        }

        function updateQuitTimers(){
            document.querySelectorAll('[data-quit-timer]').forEach(el=>{
                const h=appData.habits.find(x=>x.id===el.dataset.quitTimer);
                if(!h || h.mode!=='quit') return;
                checkQuitMilestones(h);
                const elapsed=getQuitElapsedSeconds(h);
                el.textContent=formatQuitDuration(elapsed);
                const next=getQuitNextMilestone(h);
                const card=document.querySelector(`[data-quit-card="${h.id}"]`);
                if(card){
                    const progress=card.querySelector('[data-quit-progress]');
                    const nextText=card.querySelector('[data-quit-next]');
                    const last=QUIT_MILESTONES.filter(m=>elapsed>=m.seconds).slice(-1)[0];
                    if(progress && next){
                        const from=last?last.seconds:0;
                        progress.style.width=Math.max(0,Math.min(100,((elapsed-from)/(next.seconds-from))*100))+'%';
                    } else if(progress) progress.style.width='100%';
                    if(nextText){
                        nextText.textContent=next?`Noch ${formatQuitDuration(next.seconds-elapsed)} bis zum ${next.label}-Meilenstein`:'🎉 Alle Zeit-Meilensteine erreicht';
                    }
                    const bestEl=card.querySelector('[data-quit-best]');
                    if(bestEl) bestEl.textContent=formatQuitDuration(Math.max(Number(h.quit.bestSeconds)||0,elapsed));
                }
            });
        }

        function openQuitRelapseModal(id){
            document.getElementById('quit-relapse-modal').dataset.habitId=id;
            document.getElementById('quit-relapse-reason').value='';
            document.getElementById('quit-relapse-custom').value='';
            document.getElementById('quit-relapse-modal').classList.add('open');
        }

        function closeQuitRelapseModal(){ document.getElementById('quit-relapse-modal')?.classList.remove('open'); }

        function confirmQuitRelapse(){
            const modal=document.getElementById('quit-relapse-modal');
            const id=modal?.dataset.habitId;
            const h=appData.habits.find(x=>x.id===id);
            if(!h || h.mode!=='quit') return closeQuitRelapseModal();
            normalizeQuitHabit(h);
            const now=Date.now();
            const elapsed=getQuitElapsedSeconds(h,now);
            h.quit.bestSeconds=Math.max(Number(h.quit.bestSeconds)||0,elapsed);
            const select=document.getElementById('quit-relapse-reason').value;
            const custom=document.getElementById('quit-relapse-custom').value.trim();
            const reason=custom||select||'';
            h.quit.relapseLog.push({at:now,reason});
            h.quit.startAt=now;
            save();
            closeQuitRelapseModal();
            recalcStreaks();
            renderAll();
        }

        function openQuitBreathing(id){
            const h=appData.habits.find(x=>x.id===id);
            const modal=document.getElementById('quit-breathing-modal');
            if(!h || !modal) return;
            modal.dataset.habitId=id;
            modal.classList.add('open');
            document.getElementById('breathing-countdown').textContent='60';
            document.getElementById('breathing-circle').textContent='Bereit';
            document.getElementById('breathing-circle').className='breathing-circle';
        }

        let quitBreathingTimer=null;
        function startQuitBreathing(){
            if(quitBreathingTimer) clearInterval(quitBreathingTimer);
            let remaining=60, phase=0;
            const circle=document.getElementById('breathing-circle');
            const count=document.getElementById('breathing-countdown');
            const tick=()=>{
                count.textContent=remaining;
                phase++;
                const inPhase=(phase%8)<4;
                circle.className='breathing-circle '+(inPhase?'breathe-in':'breathe-out');
                circle.textContent=inPhase?'Einatmen':'Ausatmen';
                if(remaining<=0){ clearInterval(quitBreathingTimer); quitBreathingTimer=null; circle.className='breathing-circle'; circle.textContent='Geschafft'; count.textContent='0'; return; }
                remaining--;
            };
            phase=-1; tick(); quitBreathingTimer=setInterval(tick,1000);
        }

        function closeQuitBreathing(){
            if(quitBreathingTimer) clearInterval(quitBreathingTimer);
            quitBreathingTimer=null;
            document.getElementById('quit-breathing-modal')?.classList.remove('open');
        }

        function getFirstUsedDate(habitId) {
            const habit=appData.habits.find(h=>h.id===habitId);
            if(habit?.mode==='quit'){
                normalizeQuitHabit(habit);
                return getLogicalDateFromTimestamp(habit.quit.startAt);
            }
            let firstDate = null;
            for (let dateStr in appData.history) {
                let task = appData.history[dateStr][habitId];
                if (task && (task.done === true || task.val > 0 || task.joker === true)) {
                    if (!firstDate || dateStr < firstDate) firstDate = dateStr;
                }
            }
            return firstDate;
        }

        function isHabitScheduledOn(h,dateStr){
            if(!h||h.mode==='flex'||h.mode==='quit') return true;
            if(!Array.isArray(h.scheduleDays)||!h.scheduleDays.length) return true;
            const date=new Date(`${dateStr}T12:00:00`);
            return !Number.isNaN(date.getTime()) && h.scheduleDays.map(Number).includes(date.getDay());
        }
        function getWeekStartDateKey(dateStr){
            const date=new Date(`${dateStr}T12:00:00`);
            if(Number.isNaN(date.getTime())) return dateStr;
            date.setDate(date.getDate()-((date.getDay()+6)%7));
            return formatDateLocal(date);
        }
        function getWeeklyHabitProgress(h,dateStr=getLogicalDateStr()){
            const start=new Date(`${getWeekStartDateKey(dateStr)}T12:00:00`);
            let done=0;
            for(let offset=0;offset<7;offset++){
                const date=new Date(start); date.setDate(start.getDate()+offset);
                const key=formatDateLocal(date), task=appData.history[key]?.[h.id];
                if(task&&(task.done===true||(h.mode==='counter'&&Number(task.val)>=Number(h.target)))) done++;
            }
            const target=Math.max(1,Number(h.target)||1);
            return {done,target,pct:Math.min(100,Math.round(done/target*100)),startKey:formatDateLocal(start)};
        }

        function getHabitStatus(h, dateStr) {
            if (dateStr > getLogicalDateStr()) return null;
            if(!isHabitScheduledOn(h,dateStr)) return null;
            const firstUsed = getFirstUsedDate(h.id);
            if (firstUsed && dateStr < firstUsed) return null; 
            if (!firstUsed && dateStr !== getLogicalDateStr()) return null;
            const dayRecord = appData.history[dateStr];
            const task = dayRecord ? dayRecord[h.id] : null;
            
            if (task?.joker) return true;
            if (h.mode === 'quit') return getQuitDayStatus(h,dateStr);
            if (h.mode === 'negative') {
                if (dateStr < getLogicalDateStr() && (!dayRecord || !task)) {
                    return null;
                }
                return task?.done ? false : true;
            }
            
            if (h.mode === 'counter') return !!(task?.done || (task?.val >= h.target));
            return !!task?.done;
        }

        function getDailyGlobalStat(dStr) {
            let total = 0;
            let done = 0;
            appData.habits.forEach(h => {
                if(h.mode==='flex') return;
                let stat = getHabitStatus(h, dStr);
                if (stat !== null) {
                    total++;
                    if (stat === true) done++;
                }
            });
            if (appData.settings?.calories?.perfectDayRequired) { const calGoal=getCalorieGoalForDate(dStr); const calTotal=getCalorieTotalForDate(dStr); if(calTotal>0 && isCaloriePerfectDay(dStr)) { total++; done++; } else if(calTotal>0) { total++; } }
            if (total === 0) return null; 
            return { total, done, pct: Math.round((done / total) * 100) };
        }

        function toggleHabit(id) {
            const todayStr = getLogicalDateStr();
            if(!isDayEditable(todayStr)) return alert('🌙 Der heutige Tag ist bereits abgeschlossen.');
            if(!appData.history[todayStr]) appData.history[todayStr] = {};
            const h = appData.habits.find(x => x.id === id);
            if(!h) return;
            if(!appData.history[todayStr][id]) appData.history[todayStr][id] = { done: false, val: 0, joker: false };
            const task = appData.history[todayStr][id];

            const wasCompleted = getHabitStatus(h, todayStr);
            if(h.mode === 'quit') return;
            if(h.mode === 'counter') {
                let step = 1;
                if (h.target <= 10) step = 1;
                else if (h.target <= 100) step = 10;
                else if (h.target <= 1000) step = 100;
                else if (h.target <= 10000) step = 1000;
                else if (h.target <= 100000) step = 10000;
                else step = Math.pow(10, Math.floor(Math.log10(h.target)) - 1);
                task.val = (task.val || 0) + step;
                if(task.val >= h.target) task.done = true;
            } else {
                task.done = !task.done;
                task.joker = false;
            }

            const isCompletedNow = getHabitStatus(h, todayStr);
            if(!wasCompleted && isCompletedNow && h.mode !== 'negative') {
                awardXP(15);
                if(Math.random() < 0.25 && appData.emotes.length < 20) {
                    const e = emotePool[Math.floor(Math.random() * emotePool.length)];
                    appData.emotes.push(e);
                    task.earnedEmote = e; 
                    showEmoteModal(e);
                }
            } else if (wasCompleted && !isCompletedNow && h.mode !== 'negative') {
                removeXP(15);
                if (task.earnedEmote) {
                    const emoteIdx = appData.emotes.lastIndexOf(task.earnedEmote);
                    if(emoteIdx > -1) {
                        appData.emotes.splice(emoteIdx, 1);
                        selectedFusionEmotes = []; 
                    }
                    delete task.earnedEmote;
                }
            }

            save(); recalcStreaks(); renderAll();
        }

        function useJoker(id) {
            if(appData.jokers <= 0) return;
            const todayStr = getLogicalDateStr();
            if(!isDayEditable(todayStr)) return alert('🌙 Der heutige Tag ist bereits abgeschlossen.');
            if(!appData.history[todayStr]) appData.history[todayStr] = {};
            appData.jokers--;
            appData.history[todayStr][id] = { done: true, val: 0, joker: true };
            save();
            recalcStreaks(); renderAll();
        }

        function showEmoteModal(e) {
            const m = document.getElementById('emote-modal');
            document.getElementById('emote-display').innerText = e;
            m.style.display = 'flex';
        }

        function getIndividualStreak(h) {
            if(h.mode==='flex'){
                const today=getLogicalDateStr();
                let weekStart=new Date(`${getWeekStartDateKey(today)}T12:00:00`);
                const thisWeek=getWeeklyHabitProgress(h,today);
                if(thisWeek.done<thisWeek.target) weekStart.setDate(weekStart.getDate()-7);
                let weeks=0;
                while(true){
                    const progress=getWeeklyHabitProgress(h,formatDateLocal(weekStart));
                    if(progress.done>=progress.target) weeks++;
                    else break;
                    weekStart.setDate(weekStart.getDate()-7);
                    if(weeks>520) break;
                }
                return weeks;
            }
            let count = 0;
            let checkDate = new Date();
            if(checkDate.getHours() < (appData.settings.resetTime||3)) checkDate.setDate(checkDate.getDate() - 1);
            let todayStr = formatDateLocal(checkDate);

            let statToday = getHabitStatus(h, todayStr);
            if (statToday === true) count++;
            else if(statToday===false) return count;
            
            checkDate.setDate(checkDate.getDate() - 1);
            while(true) {
                let dStr = formatDateLocal(checkDate);
                if(!isHabitScheduledOn(h,dStr)) { checkDate.setDate(checkDate.getDate()-1); continue; }
                let stat = getHabitStatus(h, dStr);
                if(stat === true) count++;
                else if (stat === false || stat === null) break;
                checkDate.setDate(checkDate.getDate() - 1);
            }
            return count;
        }

        function recalcStreaks() {
            const todayStr=getLogicalDateStr();
            const dailyHabits=appData.habits.filter(h=>h.mode!=='flex');
            const todayDue=dailyHabits.filter(h=>isHabitScheduledOn(h,todayStr));
            const habitsDone=todayDue.length>0 && todayDue.every(h=>getHabitStatus(h,todayStr)===true);
            const caloriesOk=!appData.settings?.calories?.perfectDayRequired || isCalorieDayInGreen(todayStr);
            const doneToday=habitsDone && caloriesOk;
            document.getElementById('perfect-day-banner').style.display=(doneToday)?'block':'none';
            const topPill=document.getElementById('topbar-status-pill');
            if(topPill) topPill.textContent=doneToday ? '✨ Perfekter Tag' : `🔥 ${appData.streak||0} Streak`;
            if(doneToday && appData.habits.length>0) { /* Anzeige bleibt bewusst ohne Render-Schleife */ }

            let currentCount=0;
            let checkDate=new Date();
            if(checkDate.getHours()<(appData.settings.resetTime||3)) checkDate.setDate(checkDate.getDate()-1);

            while(dailyHabits.length) {
                let dStr=formatDateLocal(checkDate);
                const dueHabits=dailyHabits.filter(h=>isHabitScheduledOn(h,dStr));
                if(!dueHabits.length){ checkDate.setDate(checkDate.getDate()-1); continue; }
                let allDone=dueHabits.every(h=>getHabitStatus(h,dStr)===true);
                if(appData.settings?.calories?.perfectDayRequired) allDone = allDone && isCaloriePerfectDay(dStr);
                if(allDone) currentCount++;
                else if(dStr!==todayStr) break;
                checkDate.setDate(checkDate.getDate()-1);
            }

            const previousBest=Number(appData.bestStreak)||0;
            appData.streak=currentCount;

            if(appData.streak>previousBest) {
                appData.bestStreak=appData.streak;
                const milestones=[
                    {d:3,n:'Anlauf',icon:'🌱'},{d:7,n:'Basis',icon:'🥉'},{d:14,n:'Rhythmus',icon:'⚡'},
                    {d:21,n:'Zündung',icon:'🔥'},{d:42,n:'Marathon',icon:'🏃'},{d:50,n:'Jubiläum',icon:'🎉'},
                    {d:100,n:'Maschine',icon:'🤖'},{d:180,n:'Ausdauer',icon:'💎'},{d:365,n:'Legende',icon:'👑'}
                ];
                const reached=milestones.find(m=>previousBest<m.d && appData.bestStreak>=m.d);
                if(reached) {
                    setTimeout(()=>{
                        showMilestoneToast(`${reached.icon} ${reached.n}`,`${reached.d} Tage erreicht – die Plakette gehört jetzt dauerhaft dir!`);
                        triggerConfetti();
                    },120);
                }
            }
            save();
        }

        function renderTodayWelcome(){
            const today=getLogicalDateStr();
            const welcomeTitle=document.getElementById('today-welcome-title');
            const profileName=String(appData.onboarding?.name||'').trim();
            if(welcomeTitle) welcomeTitle.textContent=profileName?`Hallo, ${profileName}!`:'Kleine Schritte zählen.';
            const due=appData.habits.filter(h=>h.mode!=='flex'&&isHabitScheduledOn(h,today));
            const done=due.filter(h=>getHabitStatus(h,today)===true).length;
            const pct=due.length?Math.round(done/due.length*100):0;
            const value=document.getElementById('daily-progress-value');
            const count=document.getElementById('daily-progress-count');
            const message=document.getElementById('daily-progress-message');
            const ring=document.getElementById('daily-progress-ring');
            const streak=document.getElementById('welcome-streak');
            if(value) value.textContent=`${pct}%`;
            if(count) count.textContent=due.length?`${done} von ${due.length} Routinen`:'Heute keine Routine geplant';
            if(message) message.textContent=!appData.habits.length?'Lege deine erste Routine an.':!due.length?'Ein Pausentag gehört zum Rhythmus.':done===due.length?'Stark — dein heutiger Rhythmus sitzt.':'Jeder Check-in bringt dich näher.';
            if(ring){ ring.style.setProperty('--progress',`${pct*3.6}deg`); ring.setAttribute('aria-label',`${pct} Prozent der heutigen Routinen erledigt`); }
            if(streak) streak.textContent=`${appData.streak||0} ${appData.streak===1?'Tag':'Tage'}`;
        }

        function deleteHabit(id) {
            if(confirm("Habit wirklich löschen? Historie bleibt unsichtbar erhalten.")) {
                appData.habits = appData.habits.filter(h => h.id !== id);
                save(); renderAll(); updateCalDropdown();
            }
        }

        // ================= MAIN RENDER ENGINE =================
        function renderAll() {
            const todayStr = getLogicalDateStr();
            const pList = document.getElementById('list-pending');
            const cList = document.getElementById('list-completed');
            const mList = document.getElementById('manage-list-container');
            
            if(pList) pList.innerHTML = ''; 
            if(cList) cList.innerHTML = '';
            if(mList) mList.innerHTML = '';

            syncLevelFromXp();
            const levelInfo=getLevelProgress(appData.xp);
            const rankInfo=getRankInfo(levelInfo.level);
            const levelText=`Lvl ${levelInfo.level} · ${rankInfo.label}`;
            document.getElementById('txt-level').innerText = levelText;
            document.getElementById('txt-xp').innerText = levelInfo.level>=LOOPIE_MAX_LEVEL ? 'MAX · Level 1000' : `${Math.floor(levelInfo.current)} / ${levelInfo.needed} XP`;
            document.getElementById('xp-fill').style.width = `${levelInfo.pct}%`;
            const rankLine=document.getElementById('level-rank-line');
            if(rankLine) rankLine.innerHTML=`<span class="level-rank-badge">🏆 ${escapeHtml(rankInfo.label)}</span><span class="level-xp-hint">${levelInfo.level>=LOOPIE_MAX_LEVEL?'Maximallevel erreicht':'Nächstes Level: '+(levelInfo.level+1)}</span>`;

            document.getElementById('stat-streak').innerText = `${appData.streak} 🔥`;
            document.getElementById('stat-jokers').innerText = `${appData.jokers} 🛡️`;
            renderTodayWelcome();
            updateDrawerStatus();
            renderDayControl();
            renderCaloriesTab();

            appData.habits.forEach(h => {
                if(h.mode==='quit'){
                    normalizeQuitHabit(h);
                    checkQuitMilestones(h);
                    const elapsed=getQuitElapsedSeconds(h);
                    const next=getQuitNextMilestone(h);
                    const last=QUIT_MILESTONES.filter(m=>elapsed>=m.seconds).slice(-1)[0];
                    const from=last?last.seconds:0;
                    const progress=next?Math.max(0,Math.min(100,((elapsed-from)/(next.seconds-from))*100)):100;
                    const best=Math.max(Number(h.quit.bestSeconds)||0,elapsed);
                    if(elapsed>Number(h.quit.bestSeconds||0)){ h.quit.bestSeconds=elapsed; }
                    const card=document.createElement('div');
                    card.className='quit-habit-card';
                    card.dataset.quitCard=h.id;
                    card.style.borderLeft=`5px solid ${h.color}`;
                    const trophies=QUIT_MILESTONES.map(m=>{
                        const earned=h.quit.earnedMilestones.includes(m.seconds);
                        return `<div class="quit-trophy ${earned?'earned':''}" title="${m.label}"><div class="quit-trophy-icon">${earned?m.icon:'🔒'}</div><div class="quit-trophy-days">${m.short}</div></div>`;
                    }).join('');
                    const triggers=h.quit.relapseLog.slice(-4).reverse().filter(r=>r.reason).map(r=>`<span class="quit-trigger-chip">${escapeHtml(r.reason)}</span>`).join('');
                    card.innerHTML=`
                        <div class="quit-head">
                            <div class="quit-title-wrap">
                                <div class="quit-title">⏱️ ${escapeHtml(h.name)} <span class="badge" style="background:rgba(16,185,129,.12);color:#10b981;">Quit-Timer</span></div>
                                <div class="quit-sub">Seit ${new Date(h.quit.startAt).toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'})}</div>
                            </div>
                            <span class="quit-live-pill">● LIVE</span>
                        </div>
                        <div class="quit-timer" data-quit-timer="${h.id}">${formatQuitDuration(elapsed)}</div>
                        <div class="quit-timer-label">Jeder verstrichene Moment zählt</div>
                        <div class="quit-progress-track"><div class="quit-progress-fill" data-quit-progress style="width:${progress}%;"></div></div>
                        <div class="quit-next" data-quit-next>${next?`Noch ${formatQuitDuration(next.seconds-elapsed)} bis zum ${next.label}-Meilenstein`:'🎉 Alle Zeit-Meilensteine erreicht'}</div>
                        <div class="quit-stats">
                            <div class="quit-stat"><span>Persönlicher Rekord</span><strong data-quit-best>${formatQuitDuration(best)}</strong></div>
                            <div class="quit-stat"><span>Rückfälle</span><strong>${h.quit.relapseLog.length}</strong></div>
                        </div>
                        <div class="quit-trophy-row">${trophies}</div>
                        <div class="quit-actions">
                            <button class="quit-action-btn primary" onclick="openQuitBreathing('${h.id}')">🫁 Craving · 60 Sek.</button>
                            <button class="quit-action-btn danger" onclick="openQuitRelapseModal('${h.id}')">↻ Rückfall eintragen</button>
                        </div>
                        ${h.quit.why?`<div class="quit-why">💚 <strong>Warum ich durchhalte:</strong> ${escapeHtml(h.quit.why)}</div>`:''}
                        ${triggers?`<div class="quit-trigger-log">Trigger zuletzt: ${triggers}</div>`:''}
                    `;
                    if(pList) pList.appendChild(card);
                    return;
                }

                if(!isHabitScheduledOn(h,todayStr)) return;

                const isCompleted = getHabitStatus(h, todayStr);
                const item = document.createElement('div');
                item.className = `habit-item ${isCompleted ? 'completed' : ''}`;
                item.style.borderLeft = `5px solid ${h.color}`;

                let badge = ''; 
                const hStreak = getIndividualStreak(h);
                if(hStreak > 0) badge += `<span style="font-size: 11px; color: #f59e0b; margin-left: 4px; font-weight: bold;">(🔥 ${hStreak}${h.mode==='flex'?' Wochen':''})</span> `;
                
                let taskRec = appData.history[todayStr]?.[h.id];
                if(h.mode === 'negative') badge += '<span class="badge badge-neg">Nicht tun</span>';
                const weekProgress=h.mode==='flex'?getWeeklyHabitProgress(h,todayStr):null;
                if(weekProgress) badge += `<span class="badge badge-flex">Woche ${weekProgress.done}/${weekProgress.target}</span>`;
                if(taskRec?.joker) badge += ' <span class="badge badge-joker">Joker aktiv</span>';

                let controlsHTML = '';
                if(!isCompleted && appData.jokers > 0) {
                    controlsHTML += `<button class="btn-joker-use" onclick="useJoker('${h.id}')">🛡️ Nutzen</button>`;
                }
                
                if(h.mode === 'counter') {
                    controlsHTML += `<div style="font-size:13px; font-weight:bold; margin-right:8px;">${taskRec?.val||0}/${h.target}</div>`;
                    if(!isCompleted) controlsHTML += `<button class="btn-counter" onclick="toggleHabit('${h.id}')">+</button>`;
                } else {
                    controlsHTML += `<button class="btn-check ${h.mode==='negative'?'btn-check-neg':''}" onclick="toggleHabit('${h.id}')">✓</button>`;
                }

                const weekProgressHTML=weekProgress?`<div class="weekly-habit-progress"><span>${weekProgress.done} von ${weekProgress.target} Einheiten diese Woche</span><div class="weekly-habit-track"><i style="width:${weekProgress.pct}%"></i></div></div>`:'';
                item.innerHTML = `
                    <div class="habit-info">
                        <div class="habit-title">${escapeHtml(h.name)} ${badge}</div>
                        <div class="habit-meta">${isCompleted ? 'Erledigt / Geschützt' : 'Offen'}</div>
                        ${weekProgressHTML}
                    </div>
                    <div class="habit-controls">${controlsHTML}</div>
                `;
                if (isCompleted) { if(cList) cList.appendChild(item); } else { if(pList) pList.appendChild(item); }
            });
            if(mList) {
                appData.habits.forEach(h => {
                    const mItem = document.createElement('div');
                    mItem.style.cssText = "display:flex; align-items:center; justify-content:space-between; background:var(--bg-dark); padding:10px; border-radius:8px; gap:8px; border:1px solid var(--panel-brd);";
                    mItem.innerHTML = `
                        <input type="text" id="rename-input-${h.id}" value="${h.name}" style="margin:0; padding:6px 10px; font-size:13px; flex:1;">
                        <button onclick="renameHabit('${h.id}')" style="width:auto; margin:0; padding:6px 12px; background:var(--accent); border:none; color:white; border-radius:6px; font-size:12px; font-weight:bold; cursor:pointer;">Speichern</button>
                        <button onclick="deleteHabit('${h.id}')" style="width:auto; margin:0; padding:6px 12px; background:transparent; border:1px solid #ef4444; color:#ef4444; border-radius:6px; font-size:12px; cursor:pointer;">🗑</button>
                    `;
                    mList.appendChild(mItem);
                });
                if(appData.habits.length === 0) mList.innerHTML = '<p style="color:var(--text-mut); font-size:13px; text-align:center;">Keine Gewohnheiten angelegt.</p>';
            }

            if(pList && pList.innerHTML === '') pList.innerHTML = '<p style="color:var(--text-mut); font-size:13px; text-align:center; padding:10px;">🎉 Alles geschafft!</p>';
            if(cList && cList.innerHTML === '') cList.innerHTML = '<p style="color:var(--text-mut); font-size:13px; text-align:center; padding:10px;">Noch nichts beendet.</p>';

            renderInventar();
            if(document.getElementById('view-calendar').classList.contains('active')) renderCalendarTab();
            
            renderWeightLineChart();
            renderWeightAnalysisModule();
            renderWeightHistoryLists();
            renderWeightGoal();
        }

        // ================= INVENTAR & FUSION =================
        function renderInventar() {
            const grid = document.getElementById('inventar-grid');
            const btn = document.getElementById('btn-fusion');
            if(!grid) return;
            grid.innerHTML = '';
            
            for(let i=0; i<20; i++) {
                const slot = document.createElement('div');
                slot.className = 'emote-slot';
                if(i < appData.emotes.length) {
                    slot.classList.add('filled');
                    slot.innerText = appData.emotes[i];
                    if(selectedFusionEmotes.includes(i)) slot.classList.add('selected');
                    slot.onclick = () => {
                        const idx = selectedFusionEmotes.indexOf(i);
                        if(idx > -1) selectedFusionEmotes.splice(idx, 1);
                        else if (selectedFusionEmotes.length < 5) selectedFusionEmotes.push(i);
                        renderInventar();
                    };
                }
                grid.appendChild(slot);
            }
            if(btn) {
                btn.disabled = selectedFusionEmotes.length !== 5;
                btn.innerText = selectedFusionEmotes.length === 5 ? "Fusion starten (🔮)" : `Wähle 5 Emotes (${selectedFusionEmotes.length}/5)`;
            }
        }

        function fuseEmotes() {
            if(selectedFusionEmotes.length !== 5) return;
            selectedFusionEmotes.sort((a,b) => b-a).forEach(idx => {
                appData.emotes.splice(idx, 1);
            });
            appData.jokers++;
            selectedFusionEmotes = [];
            save(); renderAll();
            alert("✨ Fusion erfolgreich! Du hast 1 neuen Joker geschmiedet.");
        }

        // ================= ADVANCED CALENDAR ENGINE =================
        function updateCalDropdown() {
            const sel = document.getElementById('cal-habit-select');
            if(!sel) return;
            const currentVal = sel.value;
            
            let options = `<option value="GLOBAL">🌐 Globaler Fortschritt (Alle)</option>`;
            options += appData.habits.map(h => `<option value="${h.id}">${h.name}</option>`).join('');
            sel.innerHTML = options;
            
            if (currentVal && document.querySelector(`#cal-habit-select option[value="${currentVal}"]`)) {
                sel.value = currentVal;
            } else {
                sel.value = 'GLOBAL';
            }
        }
        function resetCalOffset() { calOffset = 0; }
        function changeCalOffset(delta) { calOffset = Math.max(0, calOffset + delta); renderCalendarTab(); }

        function switchTimeframe(tf) {
            calendarTimeframe = tf;
            document.querySelectorAll('.timeframe-btn').forEach(b => b.classList.remove('active'));
            const activeBtn = document.getElementById(`tf-${tf}`);
            if(activeBtn) activeBtn.classList.add('active');
            resetCalOffset();
            renderCalendarTab();
        }

        function renderCalendarTab() {
            const selId = document.getElementById('cal-habit-select').value;
            const habit = selId !== 'GLOBAL' ? appData.habits.find(h => h.id === selId) : null;
            const zone = document.getElementById('calendar-render-zone');
            
            if(!zone) return;
            if(!habit && selId !== 'GLOBAL') { zone.innerHTML = '<p style="color:var(--text-mut); text-align:center; padding:20px;">Kein Habit angelegt.</p>'; return; }

            const now = new Date();
            let renderedDays = 0; let successDays = 0;

            if (calendarTimeframe === 'Woche') {
                now.setDate(now.getDate() - (calOffset * 7));
                let tIdx = now.getDay() === 0 ? 6 : now.getDay() - 1;
                let startD = new Date(now); startD.setDate(startD.getDate() - tIdx);
                let endD = new Date(startD); endD.setDate(endD.getDate() + 6);
                document.getElementById('calendar-title').innerText = `${startD.toLocaleDateString('de-DE',{day:'2-digit',month:'short'})} - ${endD.toLocaleDateString('de-DE',{day:'2-digit',month:'short'})}`;

                let html = `<div class="week-grid">`;
                const tNames = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
                for(let i=0; i<7; i++) {
                    let d = new Date(startD);
                    d.setDate(startD.getDate() + i);
                    let dStr = formatDateLocal(d);
                    
                    let bg = 'var(--color-empty)'; let txt = ''; let tColor = 'inherit';
                    if (selId === 'GLOBAL') {
                        let gStat = getDailyGlobalStat(dStr);
                        if (gStat) {
                            let p = gStat.pct;
                            let hue = p * 1.2; 
                            let hColor = `hsl(${hue}, 80%, 45%)`;
                            bg = `linear-gradient(to top, ${hColor} 0%, ${hColor} ${p}%, var(--color-empty) ${p}%, var(--color-empty) 100%)`;
                            
                            if (p === 100) { txt = '✓'; successDays++; tColor = '#fff'; }
                            else { txt = `${p}%`; tColor = '#fff'; }
                            renderedDays++;
                        }
                    } else {
                        let dayRecord = appData.history[dStr];
                        let task = dayRecord ? dayRecord[habit.id] : null;
                        
                        if (task?.joker) {
                            bg = 'rgba(245, 158, 11, 0.25)';
                            txt = '🛡️'; successDays++; renderedDays++; tColor = '#f59e0b';
                        } else if(habit.mode==='flex'){
                            if(task?.done){ bg='rgba(16, 185, 129, 0.2)'; txt='✓'; successDays++; renderedDays++; tColor='#10b981'; }
                        } else {
                            let stat = getHabitStatus(habit, dStr);
                            if(stat === true) { bg = 'rgba(16, 185, 129, 0.2)'; txt = '✓'; successDays++; renderedDays++; tColor = '#10b981';}
                            else if(stat === false) { bg = 'rgba(239, 68, 68, 0.2)'; txt = '✗'; renderedDays++; tColor = '#ef4444';}
                        }
                    }

                    html += `<div class="grid-day-col"><div style="font-size:11px; color:var(--text-mut);">${tNames[i]}</div><div class="grid-square" style="background:${bg}; color:${tColor}; font-size:${(selId==='GLOBAL' && txt!=='✓' && txt!=='') ? '10px' : '12px'}">${txt}</div></div>`;
                }
                zone.innerHTML = html + `</div>`;
            } 
            else if (calendarTimeframe === 'Monat') {
                now.setMonth(now.getMonth() - calOffset);
                document.getElementById('calendar-title').innerText = now.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
                const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
                const fDay = new Date(now.getFullYear(), now.getMonth(), 1);
                
                let html = `<div class="month-grid">`;
                ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].forEach(t => html += `<div class="month-header">${t}</div>`);
                for(let o=0; o<(fDay.getDay()===0?6:fDay.getDay()-1); o++) html += `<div></div>`;
                for(let i = 1; i <= dim; i++) {
                    let dStr = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(i).padStart(2,'0')}`;
                    let bg = 'var(--color-empty)'; let opacity = 0.9; let txtColor = 'inherit'; let innerTxt = i;
                    if (selId === 'GLOBAL') {
                        let gStat = getDailyGlobalStat(dStr);
                        if (gStat) {
                            let p = gStat.pct;
                            let hue = p * 1.2;
                            let hColor = `hsl(${hue}, 80%, 45%)`;
                            bg = `linear-gradient(to top, ${hColor} 0%, ${hColor} ${p}%, var(--color-empty) ${p}%, var(--color-empty) 100%)`;
                            if(p === 100) successDays++;
                            renderedDays++;
                            txtColor = '#fff';
                        } else { opacity = 0.3; }
                    } else {
                        let dayRecord = appData.history[dStr];
                        let task = dayRecord ? dayRecord[habit.id] : null;

                        if (task?.joker) {
                            bg = '#f59e0b';
                            innerTxt = '🛡️'; successDays++; renderedDays++; txtColor = '#000';
                        } else if(habit.mode==='flex'){
                            if(task?.done){ bg='#10b981'; successDays++; renderedDays++; txtColor='#fff'; }
                        } else {
                            const stat = getHabitStatus(habit, dStr);
                            if(stat === true) { bg = '#10b981'; successDays++; renderedDays++; txtColor = '#fff';}
                            else if(stat === false) { bg = '#ef4444'; renderedDays++; txtColor = '#fff';}
                            if(stat === null) opacity = 0.3;
                        }
                    }

                    html += `<div class="month-day" style="background:${bg}; opacity:${opacity}; color:${txtColor}; border: ${selId==='GLOBAL' && opacity !== 0.3 ? '1px solid rgba(0,0,0,0.1)' : 'none'}">${innerTxt}</div>`;
                }
                zone.innerHTML = html + `</div>`;
            } 
            else if (calendarTimeframe === 'Jahr') {
                now.setFullYear(now.getFullYear() - calOffset);
                document.getElementById('calendar-title').innerText = `Jahr ${now.getFullYear()}`;
                let html = `<div class="year-matrix">`;
                let days = now.getFullYear() % 4 === 0 ? 366 : 365;
                for(let t=0; t<days; t++) {
                    let d = new Date(now.getFullYear(), 0, 1 + t);
                    let dStr = formatDateLocal(d);
                    
                    let bg = 'var(--color-empty)'; let opacity = 1;
                    if (selId === 'GLOBAL') {
                        let gStat = getDailyGlobalStat(dStr);
                        if (gStat) {
                            let p = gStat.pct;
                            let hue = p * 1.2;
                            let hColor = `hsl(${hue}, 80%, 45%)`;
                            bg = `linear-gradient(to top, ${hColor} 0%, ${hColor} ${p}%, var(--color-empty) ${p}%, var(--color-empty) 100%)`;
                            if(p === 100) successDays++;
                            renderedDays++;
                        } else { opacity = 0.2; }
                    } else {
                        let dayRecord = appData.history[dStr];
                        let task = dayRecord ? dayRecord[habit.id] : null;

                        if(task?.joker) {
                            bg = '#f59e0b';
                            successDays++; renderedDays++;
                        } else if(habit.mode==='flex'){
                            if(task?.done){ bg='#10b981'; successDays++; renderedDays++; }
                        } else {
                            const stat = getHabitStatus(habit, dStr);
                            if(stat === true) { bg = '#10b981'; successDays++; renderedDays++;}
                            else if(stat === false) { bg = '#ef4444'; renderedDays++;}
                            if(stat === null) opacity = 0.2;
                        }
                    }
                    html += `<div class="year-square" style="background:${bg}; opacity:${opacity};"></div>`;
                }
                zone.innerHTML = html + `</div>`;
            }

            let pct = renderedDays > 0 ? Math.round((successDays/renderedDays)*100) : 0;
            const percentLabel=document.getElementById('cal-percent');
            if(percentLabel){
                if(habit?.mode==='flex'&&calendarTimeframe==='Woche'){
                    const progress=getWeeklyHabitProgress(habit,formatDateLocal(now));
                    percentLabel.innerText=`${progress.done}/${progress.target} Wochenziel`;
                }else if(habit?.mode==='flex'){
                    percentLabel.innerText=`${successDays} Einheiten im ${calendarTimeframe.toLowerCase()}`;
                }else percentLabel.innerText=`${pct}% ${selId === 'GLOBAL' ? 'Perfekte Tage' : 'Erfolg'}`;
            }
            // Render Milestones / Achievement Collection
            let curStrk=0;
            let checkD=new Date();
            while(true) {
                let dStr=formatDateLocal(checkD);
                if(selId==='GLOBAL') {
                    let gStat=getDailyGlobalStat(dStr);
                    if(gStat && gStat.pct===100) curStrk++;
                    else if(gStat && gStat.pct<100) break;
                    let earliest=null;
                    appData.habits.forEach(h=>{
                        let f=getFirstUsedDate(h.id);
                        if(f && (!earliest || f<earliest)) earliest=f;
                    });
                    if(!earliest || dStr<=earliest) break;
                } else {
                    let st=getHabitStatus(habit,dStr);
                    if(st===true) curStrk++; else if(st===false) break;
                    const fUsed=getFirstUsedDate(habit.id);
                    if(fUsed && dStr<=fUsed) break;
                    if(!fUsed) break;
                }
                checkD.setDate(checkD.getDate()-1);
            }

            const msData=[
                {d:3,n:'Anlauf',icon:'🌱'},
                {d:7,n:'Basis',icon:'🥉'},
                {d:14,n:'Rhythmus',icon:'⚡'},
                {d:21,n:'Zündung',icon:'🔥'},
                {d:42,n:'Marathon',icon:'🏃'},
                {d:50,n:'Jubiläum',icon:'🎉'},
                {d:100,n:'Maschine',icon:'🤖'},
                {d:180,n:'Ausdauer',icon:'💎'},
                {d:365,n:'Legende',icon:'👑'}
            ];

            const bestStreak=Math.max(Number(appData.bestStreak)||0,curStrk);
            const unlockedCount=msData.filter(m=>bestStreak>=m.d).length;
            const activeCount=msData.filter(m=>curStrk>=m.d).length;
            const nextMilestone=msData.find(m=>bestStreak<m.d);
            let progressPct=100;
            if(nextMilestone) {
                const previous=[...msData].reverse().find(m=>bestStreak>=m.d);
                const from=previous?previous.d:0;
                progressPct=Math.max(0,Math.min(100,((bestStreak-from)/(nextMilestone.d-from))*100));
            }

            const mZone=document.getElementById('milestone-zone');
            if(mZone) {
                mZone.innerHTML=`
                    <div class="streak-hero">
                        <div class="streak-stat"><span>Aktuelle Serie</span><strong>${curStrk} 🔥</strong></div>
                        <div class="streak-stat accent"><span>Dein Rekord</span><strong>${bestStreak} 🏆</strong></div>
                    </div>
                    <div class="milestone-summary">
                        <div class="milestone-summary-top">
                            <span class="milestone-summary-title">🏅 Deine Sammlung</span>
                            <span class="milestone-summary-meta">${unlockedCount}/${msData.length} gesammelt · ${activeCount} aktuell aktiv</span>
                        </div>
                        <div class="milestone-progress-track"><div class="milestone-progress-fill" style="width:${progressPct}%;"></div></div>
                        <div class="milestone-next">
                            ${nextMilestone?`Nächstes Ziel: <strong style="color:var(--text-main);">${nextMilestone.d} Tage</strong> – ${nextMilestone.n}`:'🎉 Alle aktuellen Meilensteine freigeschaltet!'}
                        </div>
                    </div>
                    <div class="ms-grid">
                        ${msData.map(m=>{
                            const earned=bestStreak>=m.d, current=curStrk>=m.d;
                            const status=current?'Aktuell aktiv':earned?'Gesammelt':'Noch gesperrt';
                            return `<div class="ms-item ${earned?'earned':'locked'} ${current?'current':''}">
                                <div class="ms-item-icon">${earned?m.icon:'🔒'}</div>
                                <div class="ms-item-body">
                                    <div class="ms-item-title">${m.n}</div>
                                    <div class="ms-item-days">${m.d} Tage am Stück</div>
                                    <div class="ms-item-status">${status}</div>
                                </div>
                            </div>`;
                        }).join('')}
                    </div>
                    <div class="milestone-footnote">
                        🏆 <strong style="color:var(--text-main);">Einmal gesammelt, bleibt die Plakette erhalten.</strong>
                        Deine aktuelle Serie kann dagegen wieder auf 0 fallen. So kannst du Fortschritt verlieren,
                        ohne bereits freigeschaltete Erfolge zu verlieren.
                    </div>`;
            }
        }

        // ================= PROFESSIONAL CALORIE TRACKER =================
        const CAL_MEALS = {
            breakfast:{label:'Frühstück',icon:'🌅'},
            lunch:{label:'Mittagessen',icon:'☀️'},
            dinner:{label:'Abendessen',icon:'🌙'},
            snacks:{label:'Snacks',icon:'🥨'}
        };
        let calorieSelectedDate = getLogicalDateStr();

        function ensureCalorieData(){
            if(!appData.calories || typeof appData.calories!=='object') appData.calories={entries:[],xpAwardedDates:{},foodDatabase:[]};
            if(!Array.isArray(appData.calories.entries)) appData.calories.entries=[];
            if(!appData.calories.xpAwardedDates || typeof appData.calories.xpAwardedDates!=='object') appData.calories.xpAwardedDates={};
            if(!Array.isArray(appData.calories.foodDatabase)) appData.calories.foodDatabase=[];
            if(!Array.isArray(appData.settings.calories.favorites)) appData.settings.calories.favorites=[];
            if(!appData.settings.calories.profile) appData.settings.calories.profile={sex:'female',age:30,height:170,weight:70,activity:1.375};
            if(!appData.settings.calories.macroGoalMode) appData.settings.calories.macroGoalMode='grams';
            if(!Number.isFinite(Number(appData.settings.calories.perfectTolerance))) appData.settings.calories.perfectTolerance=100;
            if(!Number.isFinite(Number(appData.settings.calories.proteinGoal))) appData.settings.calories.proteinGoal=0;
            if(!Number.isFinite(Number(appData.settings.calories.carbsGoal))) appData.settings.calories.carbsGoal=0;
            if(!Number.isFinite(Number(appData.settings.calories.fatGoal))) appData.settings.calories.fatGoal=0;
            if(!Number.isFinite(Number(appData.settings.calories.proteinPct))) appData.settings.calories.proteinPct=30;
            if(!Number.isFinite(Number(appData.settings.calories.carbsPct))) appData.settings.calories.carbsPct=40;
            if(!Number.isFinite(Number(appData.settings.calories.fatPct))) appData.settings.calories.fatPct=30;
            if(typeof appData.settings.calories.weekendBudgetEnabled!=='boolean') appData.settings.calories.weekendBudgetEnabled=false;
            if(!Number.isFinite(Number(appData.settings.calories.weekdayGoal))) appData.settings.calories.weekdayGoal=Number(appData.settings.calories.dailyGoal)||2200;
            if(!Number.isFinite(Number(appData.settings.calories.weekendGoal))) appData.settings.calories.weekendGoal=Number(appData.settings.calories.dailyGoal)||2200;
        }

        function syncCalorieMirror(){
            ensureCalorieData();
            try {
                appData.calories.target=Math.max(500,Number(appData.settings.calories.dailyGoal)||2200);
                const grouped={};
                appData.calories.entries.forEach(e=>{(grouped[e.dateKey]||(grouped[e.dateKey]=[])).push({id:e.id,name:e.name,kcal:e.calories,category:e.meal,protein:e.protein||0,carbs:e.carbs||0,fat:e.fat||0,dateKey:e.dateKey,timestamp:e.timestamp});});
                appData.calories.logs=grouped;
                localStorage.setItem(loopieStorageKey('loopie_calorie_entries'), JSON.stringify(appData.calories.entries));
            } catch(e) {}
        }

        function loadCalorieMirror(){
            ensureCalorieData();
            if(appData.calories.entries.length) return;
            try {
                const raw=localStorage.getItem(loopieStorageKey('loopie_calorie_entries'));
                if(!raw) return;
                const parsed=JSON.parse(raw);
                const arr=Array.isArray(parsed)?parsed:(Array.isArray(parsed?.entries)?parsed.entries:[]);
                if(arr.length) appData.calories.entries=arr.filter(e=>e&&Number(e.calories)>0);
            } catch(e) {}
        }

        function getCalorieEntriesForDate(dateKey){
            ensureCalorieData();
            return appData.calories.entries.filter(e=>e.dateKey===dateKey);
        }
        function getCalorieTotalForDate(dateKey){ return getCalorieEntriesForDate(dateKey).reduce((sum,e)=>sum+(Number(e.calories)||0),0); }
        function getCalorieGoalForDate(dateKey){
            ensureCalorieData();
            const base=Math.max(500,Number(appData.settings.calories.dailyGoal)||2200);
            if(!appData.settings.calories.weekendBudgetEnabled) return base;
            const d=new Date(`${dateKey}T12:00:00`);
            if(isNaN(d.getTime())) return base;
            const day=d.getDay();
            return day===0||day===6 ? Math.max(500,Number(appData.settings.calories.weekendGoal)||base) : Math.max(500,Number(appData.settings.calories.weekdayGoal)||base);
        }
        function getCalorieGoal(){ return getCalorieGoalForDate(calorieSelectedDate); }
        function getCalorieStatus(total, goal=getCalorieGoal()){
            const pct=goal>0?total/goal:0;
            if(total>goal) return {key:'red',label:'Ziel überschritten',color:'#ef4444',pct};
            if(pct>=.9) return {key:'yellow',label:'Fast am Limit',color:'#f59e0b',pct};
            return {key:'green',label:'Im grünen Bereich',color:'#10b981',pct};
        }
        function isCalorieDayInGreen(dateKey){
            const total=getCalorieTotalForDate(dateKey), goal=getCalorieGoalForDate(dateKey);
            return total>0 && total<=goal;
        }
        function isCaloriePerfectDay(dateKey){
            const total=getCalorieTotalForDate(dateKey), goal=getCalorieGoalForDate(dateKey);
            const tolerance=Math.max(0,Number(appData.settings?.calories?.perfectTolerance)||100);
            return total>0 && Math.abs(total-goal)<=tolerance;
        }
        function shiftDateKey(key, delta){
            const d=new Date(`${key}T12:00:00`);
            if(isNaN(d.getTime())) return getLogicalDateStr();
            d.setDate(d.getDate()+delta);
            return formatDateLocal(d);
        }
        function formatCalorieDate(key){
            const today=getLogicalDateStr();
            const d=new Date(`${key}T12:00:00`);
            if(isNaN(d.getTime())) return key;
            if(key===today) return 'Heute';
            if(key===shiftDateKey(today,-1)) return 'Gestern';
            if(key===shiftDateKey(today,1)) return 'Morgen';
            return d.toLocaleDateString('de-DE',{weekday:'short',day:'2-digit',month:'short',year:'numeric'});
        }
        function changeCalorieDate(delta){
            calorieSelectedDate=shiftDateKey(calorieSelectedDate,delta);
            renderCaloriesTab();
        }
        function jumpCalorieToday(){ calorieSelectedDate=getLogicalDateStr(); renderCaloriesTab(); }
        function saveInlineCalorieGoal(){
            const val=Math.max(500,Math.min(10000,Number(document.getElementById('calorie-inline-goal')?.value)||2200));
            appData.settings.calories.dailyGoal=val;
            const legacy=document.getElementById('setting-calorie-goal'); if(legacy) legacy.value=val;
            if(!appData.settings.calories.weekendBudgetEnabled){
                appData.settings.calories.weekdayGoal=val;
                appData.settings.calories.weekendGoal=val;
            }
            save(); renderAll();
        }

        function calorieFoodSignature(name,kcal,macros={}){
            return [String(name||'').trim().toLowerCase(),Math.round(Number(kcal)||0),Number(macros.protein||0).toFixed(1),Number(macros.carbs||0).toFixed(1),Number(macros.fat||0).toFixed(1)].join('|');
        }
        function rememberFood(name,kcal,macros={}){
            ensureCalorieData();
            const clean=String(name||'').trim();
            if(!clean || Number(kcal)<=0) return;
            const sig=calorieFoodSignature(clean,kcal,macros);
            const existing=appData.calories.foodDatabase.find(f=>calorieFoodSignature(f.name,f.kcal,f)===sig);
            if(existing){ existing.lastUsed=Date.now(); existing.useCount=(Number(existing.useCount)||0)+1; }
            else appData.calories.foodDatabase.push({name:clean,kcal:Math.round(Number(kcal)),protein:Number(macros.protein)||0,carbs:Number(macros.carbs)||0,fat:Number(macros.fat)||0,lastUsed:Date.now(),useCount:1});
            appData.calories.foodDatabase.sort((a,b)=>(b.lastUsed||0)-(a.lastUsed||0));
            appData.calories.foodDatabase=appData.calories.foodDatabase.slice(0,500);
        }
        function foodIsFavorite(food){
            ensureCalorieData();
            return appData.settings.calories.favorites.includes(calorieFoodSignature(food.name,food.kcal,food));
        }
        function toggleFoodFavoriteBySignature(sig){
            ensureCalorieData();
            const idx=appData.settings.calories.favorites.indexOf(sig);
            if(idx>=0) appData.settings.calories.favorites.splice(idx,1); else appData.settings.calories.favorites.push(sig);
            save(); renderCalorieFoodChips(); renderFoodSuggestions(true);
        }
        function saveCurrentFoodAsFavorite(){
            const name=document.getElementById('calorie-food-name')?.value.trim();
            const kcal=Number(document.getElementById('calorie-food-kcal')?.value);
            if(!name || kcal<=0) return alert('Bitte zuerst Speise und kcal eingeben.');
            const macros={protein:Number(document.getElementById('calorie-protein')?.value)||0,carbs:Number(document.getElementById('calorie-carbs')?.value)||0,fat:Number(document.getElementById('calorie-fat')?.value)||0};
            const sig=calorieFoodSignature(name,kcal,macros);
            toggleFoodFavoriteBySignature(sig);
        }
        function quickRetrackFood(index){
            const food=appData.calories.foodDatabase[index];
            if(!food) return;
            const meal=document.getElementById('calorie-meal-select')?.value||'snacks';
            createCalorieEntry(meal,food.kcal,food.name,food,calorieSelectedDate);
            renderAll();
        }
        function selectFoodSuggestion(index){
            const food=appData.calories.foodDatabase[index];
            if(!food) return;
            document.getElementById('calorie-food-name').value=food.name;
            document.getElementById('calorie-food-kcal').value=food.kcal;
            const p=document.getElementById('calorie-protein'),c=document.getElementById('calorie-carbs'),f=document.getElementById('calorie-fat');
            if(p)p.value=Number(food.protein||0)||'';
            if(c)c.value=Number(food.carbs||0)||'';
            if(f)f.value=Number(food.fat||0)||'';
            closeFoodSuggestions();
        }
        function renderFoodSuggestions(force=false){
            ensureCalorieData();
            const box=document.getElementById('food-suggestions'), input=document.getElementById('calorie-food-name');
            if(!box||!input) return;
            const q=input.value.trim().toLowerCase();
            if(!force && !q){ box.classList.remove('open'); box.innerHTML=''; return; }
            const matches=appData.calories.foodDatabase.map((f,i)=>({...f,_i:i})).filter(f=>!q||f.name.toLowerCase().includes(q)).sort((a,b)=>{
                const af=foodIsFavorite(a),bf=foodIsFavorite(b);
                if(af!==bf) return bf-af;
                return (b.lastUsed||0)-(a.lastUsed||0);
            }).slice(0,8);
            if(!matches.length){ box.innerHTML='<div class="calorie-empty">Keine gespeicherte Speise gefunden – du kannst sie neu anlegen.</div>'; box.classList.add('open'); return; }
            box.innerHTML=matches.map(f=>`<button type="button" class="food-suggestion" onclick="selectFoodSuggestion(${f._i})"><span class="food-suggestion-main"><span class="food-suggestion-name">${foodIsFavorite(f)?'⭐ ':''}${escapeHtml(f.name)}</span><span class="food-suggestion-meta">${f.useCount||1}× genutzt${appData.settings.calories.macrosEnabled?` · P ${Number(f.protein||0).toFixed(0)}g · KH ${Number(f.carbs||0).toFixed(0)}g · F ${Number(f.fat||0).toFixed(0)}g`:''}</span></span><span class="food-suggestion-kcal">${Math.round(f.kcal)} kcal</span></button>`).join('');
            box.classList.add('open');
        }
        function closeFoodSuggestions(){
            const box=document.getElementById('food-suggestions');
            if(box) box.classList.remove('open');
        }
        function handleFoodSearchKey(e){
            if(e.key==='Escape') closeFoodSuggestions();
            if(e.key==='Enter'){
                const first=document.querySelector('#food-suggestions .food-suggestion');
                if(first){ e.preventDefault(); first.click(); }
            }
        }
        function renderCalorieFoodChips(){
            const box=document.getElementById('calorie-food-chips'); if(!box) return;
            const wrapper=document.getElementById('calorie-food-shortcuts');
            ensureCalorieData();
            const favs=appData.calories.foodDatabase.filter(foodIsFavorite).slice(0,6);
            const recent=appData.calories.foodDatabase.filter(f=>!foodIsFavorite(f)).sort((a,b)=>(b.lastUsed||0)-(a.lastUsed||0)).slice(0,6);
            const foods=[...favs,...recent];
            if(wrapper) wrapper.hidden=!foods.length;
            if(!foods.length){ box.innerHTML=''; return; }
            box.innerHTML=foods.map((f)=>`<button type="button" class="food-chip ${foodIsFavorite(f)?'favorite':''}" onclick="quickRetrackFood(${appData.calories.foodDatabase.indexOf(f)})">${foodIsFavorite(f)?'⭐ ':''}${escapeHtml(f.name)} · ${Math.round(f.kcal)}</button>`).join('');
        }

        function createCalorieEntry(meal,kcal,name,macros={},dateKey=calorieSelectedDate,id=null,timestamp=null){
            ensureCalorieData();
            const n=String(name||'Eintrag').trim()||'Eintrag';
            const entry={id:id||'c_'+Date.now()+'_'+Math.random().toString(36).slice(2,7),dateKey,timestamp:timestamp||Date.now(),meal:meal||'snacks',name:n,calories:Math.round(Number(kcal)||0),protein:Math.max(0,Number(macros.protein)||0),carbs:Math.max(0,Number(macros.carbs)||0),fat:Math.max(0,Number(macros.fat)||0)};
            if(entry.calories<=0) return null;
            appData.calories.entries.push(entry);
            rememberFood(entry.name,entry.calories,entry);
            syncCalorieMirror(); save();
            return entry;
        }
        function addCalorieEntry(meal,kcal,name,macros={},dateKey=calorieSelectedDate){ createCalorieEntry(meal,kcal,name,macros,dateKey); renderAll(); }
        function addQuickCalories(meal,kcal){ createCalorieEntry(meal,kcal,`Quick +${kcal} kcal`,{},calorieSelectedDate); renderAll(); }
        function submitQuickFromCard(meal,kcal){ addQuickCalories(meal,kcal); }

        function addCalorieEntryFromForm(){
            const name=document.getElementById('calorie-food-name').value.trim();
            const kcal=Number(document.getElementById('calorie-food-kcal').value);
            if(!name) return alert('Bitte gib eine Bezeichnung ein.');
            if(!(kcal>0)) return alert('Bitte gib eine gültige Kalorienzahl ein.');
            const meal=document.getElementById('calorie-meal-select').value;
            const macros={protein:document.getElementById('calorie-protein')?.value,carbs:document.getElementById('calorie-carbs')?.value,fat:document.getElementById('calorie-fat')?.value};
            createCalorieEntry(meal,kcal,name,macros,calorieSelectedDate);
            ['calorie-food-name','calorie-food-kcal','calorie-protein','calorie-carbs','calorie-fat'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
            closeFoodSuggestions(); renderAll();
        }
        function deleteCalorieEntry(id){
            const idx=appData.calories.entries.findIndex(e=>e.id===id); if(idx<0)return;
            if(!confirm('Diesen Eintrag wirklich löschen?')) return;
            appData.calories.entries.splice(idx,1); syncCalorieMirror(); save(); renderAll();
        }
        function editCalorieEntry(id){
            const e=appData.calories.entries.find(x=>x.id===id); if(!e)return;
            const name=prompt('Speise / Eintrag',e.name); if(name===null)return;
            const kcal=prompt('Kalorien (kcal)',String(Math.round(e.calories))); if(kcal===null)return;
            const meal=prompt('Mahlzeit: breakfast / lunch / dinner / snacks',e.meal||'snacks'); if(meal===null)return;
            const validMeal=CAL_MEALS[meal]?meal:'snacks';
            if(!(Number(kcal)>0)) return alert('Ungültige Kalorienzahl.');
            e.name=name.trim()||e.name; e.calories=Math.round(Number(kcal)); e.meal=validMeal;
            if(appData.settings.calories.macrosEnabled){
                e.protein=Math.max(0,Number(prompt('Protein (g)',e.protein||0))||0);
                e.carbs=Math.max(0,Number(prompt('Kohlenhydrate (g)',e.carbs||0))||0);
                e.fat=Math.max(0,Number(prompt('Fett (g)',e.fat||0))||0);
            }
            rememberFood(e.name,e.calories,e); syncCalorieMirror(); save(); renderAll();
        }

        function calorieFavoriteSignature(entry){ return calorieFoodSignature(entry.name,entry.calories,entry); }
        function isFavoriteCalorie(entry){ return appData.settings.calories.favorites.includes(calorieFavoriteSignature(entry)); }
        function toggleCalorieFavorite(id){
            const e=appData.calories.entries.find(x=>x.id===id); if(!e)return;
            toggleFoodFavoriteBySignature(calorieFavoriteSignature(e));
        }

        function renderCalorieDateHeader(){
            const title=document.getElementById('calorie-date-title'), sub=document.getElementById('calorie-date-sub');
            if(title) title.textContent=formatCalorieDate(calorieSelectedDate);
            if(sub){
                const d=new Date(`${calorieSelectedDate}T12:00:00`);
                sub.textContent=isNaN(d.getTime())?'Tagesprotokoll':d.toLocaleDateString('de-DE',{weekday:'long',day:'2-digit',month:'long',year:'numeric'});
            }
        }
        function getMacroTargets(){
            ensureCalorieData();
            const s=appData.settings.calories, goal=getCalorieGoal();
            if(s.macroGoalMode==='percent'){
                return {protein:goal*(Number(s.proteinPct)||0)/4/100,carbs:goal*(Number(s.carbsPct)||0)/4/100,fat:goal*(Number(s.fatPct)||0)/9/100};
            }
            return {protein:Number(s.proteinGoal)||0,carbs:Number(s.carbsGoal)||0,fat:Number(s.fatGoal)||0};
        }
        function setMacroGoalMode(){
            const mode=document.getElementById('calorie-macro-mode')?.value||'grams';
            appData.settings.calories.macroGoalMode=mode;
            const labels={grams:['Protein (g)','Kohlenhydrate (g)','Fett (g)'],percent:['Protein (%)','Kohlenhydrate (%)','Fett (%)']};
            const els=[document.querySelector('#calorie-settings-protein')?.previousElementSibling,document.querySelector('#calorie-settings-carbs')?.previousElementSibling,document.querySelector('#calorie-settings-fat')?.previousElementSibling];
            labels[mode].forEach((v,i)=>{if(els[i])els[i].textContent=v;});
        }
        function renderCalorieMacros(){
            const box=document.getElementById('calorie-macros-dashboard'), modeLabel=document.getElementById('calorie-macro-mode-label');
            if(!box||!modeLabel)return;
            ensureCalorieData();
            if(!appData.settings.calories.macrosEnabled){ modeLabel.textContent='Deaktiviert'; box.innerHTML='<div class="calorie-empty">Makrotracking ist deaktiviert. Aktiviere es in den Zieleinstellungen.</div>'; return; }
            modeLabel.textContent=appData.settings.calories.macroGoalMode==='percent'?'Ziel in Prozent':'Ziel in Gramm';
            const entries=getCalorieEntriesForDate(calorieSelectedDate);
            const actual={protein:entries.reduce((a,e)=>a+(Number(e.protein)||0),0),carbs:entries.reduce((a,e)=>a+(Number(e.carbs)||0),0),fat:entries.reduce((a,e)=>a+(Number(e.fat)||0),0)};
            const targets=getMacroTargets();
            box.innerHTML=['protein','carbs','fat'].map(k=>{
                const label=k==='protein'?'Protein':k==='carbs'?'Kohlenhydrate':'Fett', target=targets[k], val=actual[k], pct=target>0?Math.min(100,val/target*100):0;
                return `<div class="macro-target-row"><div style="display:flex;justify-content:space-between;font-size:10px;font-weight:800;"><span>${label}</span><span>${val.toFixed(1)} / ${target?target.toFixed(0):'–'} g</span></div><div class="macro-target-track"><div class="macro-target-fill" style="width:${pct}%;"></div></div></div>`;
            }).join('');
        }
        function renderCalorieTodayList(){
            const list=document.getElementById('calorie-today-list'); if(!list)return;
            const entries=getCalorieEntriesForDate(calorieSelectedDate);
            if(!entries.length){list.innerHTML='<div class="calorie-empty">Noch keine Mahlzeiten eingetragen.</div>';return;}
            const groups=Object.entries(CAL_MEALS).map(([meal,m])=>{
                const group=entries.filter(e=>e.meal===meal).sort((a,b)=>(b.timestamp||0)-(a.timestamp||0));
                if(!group.length)return '';
                const total=group.reduce((a,e)=>a+(Number(e.calories)||0),0);
                return `<div style="padding:4px 0 10px;"><div class="meal-card-head"><span class="meal-title">${m.icon} ${m.label}</span><span class="meal-total">${Math.round(total)} kcal</span></div>${group.map(e=>`<div class="calorie-entry"><div class="calorie-entry-main"><div class="calorie-entry-name">${escapeHtml(e.name||'Eintrag')}</div><div class="calorie-entry-meta">${appData.settings.calories.macrosEnabled?`P ${Number(e.protein||0).toFixed(1)}g · KH ${Number(e.carbs||0).toFixed(1)}g · F ${Number(e.fat||0).toFixed(1)}g`:''}</div></div><div class="calorie-entry-kcal">${Math.round(e.calories)} kcal</div><div class="calorie-entry-actions"><button class="calorie-action" onclick="toggleCalorieFavorite('${e.id}')" title="Favorit">${isFavoriteCalorie(e)?'⭐':'☆'}</button><button class="calorie-action" onclick="editCalorieEntry('${e.id}')" title="Bearbeiten">✎</button><button class="calorie-action" onclick="deleteCalorieEntry('${e.id}')" title="Löschen">×</button></div></div>`).join('')}</div>`;
            }).join('');
            list.innerHTML=groups||'<div class="calorie-empty">Keine Einträge.</div>';
        }
        function renderCalorieWeek(){
            const grid=document.getElementById('calorie-week-grid'), avgEl=document.getElementById('calorie-week-average'), balance=document.getElementById('calorie-week-balance');
            if(!grid)return;
            const selected=new Date(`${calorieSelectedDate}T12:00:00`), day=selected.getDay(), mondayOffset=(day+6)%7, monday=new Date(selected); monday.setDate(selected.getDate()-mondayOffset);
            const days=[];
            for(let i=0;i<7;i++){const d=new Date(monday);d.setDate(monday.getDate()+i);const key=formatDateLocal(d);days.push({key,val:getCalorieTotalForDate(key),goal:getCalorieGoalForDate(key),label:d.toLocaleDateString('de-DE',{weekday:'short'}).slice(0,2)});}
            const recorded=days.filter(d=>d.val>0), avg=recorded.length?recorded.reduce((a,d)=>a+d.val,0)/recorded.length:0;
            if(avgEl)avgEl.textContent=`Ø ${Math.round(avg).toLocaleString('de-DE')} kcal / erfasstem Tag · ${recorded.length}/7 Tage`;
            const maxBar=Math.max(...days.map(d=>d.goal),...days.map(d=>d.val),1);
            grid.innerHTML=days.map(d=>`<div class="calorie-day-col"><div class="calorie-day-value">${d.val?Math.round(d.val):'–'}</div><div class="calorie-day-bar-wrap"><div class="calorie-day-bar" style="height:${Math.max(2,Math.min(100,d.val/maxBar*100))}%;background:${d.val>d.goal?'#ef4444':d.val>=d.goal*.9?'#f59e0b':'var(--accent)'};"></div></div><div class="calorie-day-label">${d.label}</div></div>`).join('');
            const weekToDate=days.filter(d=>d.key<=calorieSelectedDate), targetSum=weekToDate.reduce((a,d)=>a+d.goal,0), actualSum=weekToDate.reduce((a,d)=>a+d.val,0), diff=actualSum-targetSum;
            if(balance) balance.innerHTML=[['Wochenziel',Math.round(targetSum)+' kcal'],['Gegessen',Math.round(actualSum)+' kcal'],['Bilanz',(diff>=0?'+':'')+Math.round(diff)+' kcal']].map(x=>`<div class="calorie-stat"><span>${x[0]}</span><strong>${x[1]}</strong></div>`).join('');
            renderWeeklyMacroAnalysis(days);
        }
        function renderWeeklyMacroAnalysis(days){
            const box=document.getElementById('calorie-week-macro-analysis'), summary=document.getElementById('calorie-macro-summary');
            if(!box||!summary)return;
            if(!appData.settings.calories.macrosEnabled){summary.innerHTML='';box.innerHTML='';return;}
            const all=days.flatMap(d=>getCalorieEntriesForDate(d.key));
            const sums={protein:all.reduce((a,e)=>a+(Number(e.protein)||0),0),carbs:all.reduce((a,e)=>a+(Number(e.carbs)||0),0),fat:all.reduce((a,e)=>a+(Number(e.fat)||0),0)};
            summary.innerHTML=[['Protein',sums.protein,'g'],['Kohlenhydrate',sums.carbs,'g'],['Fett',sums.fat,'g']].map(x=>`<div class="macro-chip"><span>${x[0]}</span><strong>${x[1].toFixed(0)} ${x[2]}</strong></div>`).join('');
            const kcal={protein:sums.protein*4,carbs:sums.carbs*4,fat:sums.fat*9}, total=kcal.protein+kcal.carbs+kcal.fat||1;
            box.innerHTML='<div style="font-size:10px;font-weight:900;margin-bottom:4px;">Makroverteilung der erfassten Woche</div>'+['protein','carbs','fat'].map(k=>{
                const label=k==='protein'?'Protein':k==='carbs'?'Kohlenhydrate':'Fett', pct=kcal[k]/total*100;
                return `<div class="calorie-analysis-row"><span class="label">${label}</span><div class="calorie-analysis-track"><div class="calorie-analysis-fill" style="width:${pct}%;"></div></div><span class="calorie-analysis-value">${pct.toFixed(0)}%</span></div>`;
            }).join('');
        }
        function renderCalorieWeightCorrelation(){
            const box=document.getElementById('calorie-weight-correlation'); if(!box)return;
            const pairs=[];
            (appData.weight||[]).forEach(w=>{const key=getWeightEntryDateKey(w);const cal=getCalorieTotalForDate(key);if(key&&Number(w.value)>0&&cal>0)pairs.push({w:Number(w.value),cal,date:key});});
            if(pairs.length<2){box.innerHTML='<strong>Kalorien ↔ Gewicht</strong><br>Noch nicht genug Überschneidungsdaten für eine Verlaufsauswertung. Erfasst mindestens zwei Tage mit Gewicht und Kalorien.';return;}
            const avgCal=pairs.reduce((a,p)=>a+p.cal,0)/pairs.length, first=pairs[0], last=pairs[pairs.length-1], weightDelta=last.w-first.w;
            const calDelta=last.cal-first.cal;
            box.innerHTML=`<strong>Kalorien ↔ Gewicht</strong><br>${pairs.length} gemeinsame Mess-Tage · Ø ${Math.round(avgCal).toLocaleString('de-DE')} kcal/Tag · Gewicht von <strong>${first.w.toFixed(1)} kg</strong> auf <strong>${last.w.toFixed(1)} kg</strong> (${weightDelta>=0?'+':''}${weightDelta.toFixed(1)} kg).<br><span style="font-size:9px;">Die Darstellung beschreibt einen zeitlichen Zusammenhang der erfassten Werte und ist keine Kausalitätsaussage.</span>`;
        }
        function toggleCalorieSettingsPanel(){
            const panel=document.getElementById('calorie-settings-panel'); if(!panel)return;
            panel.classList.toggle('open'); if(panel.classList.contains('open'))populateCalorieSettingsUI();
        }
        function setCalorieGoalMode(){ const mode=document.getElementById('calorie-goal-mode')?.value||'maintain'; appData.settings.calories.goalMode=mode; }
        function toggleCalorieWeekendFields(){
            const on=!!document.getElementById('calorie-weekend-enabled')?.checked;
            const a=document.getElementById('calorie-weekday-field'),b=document.getElementById('calorie-weekend-field');
            if(a)a.style.display=on?'block':'none'; if(b)b.style.display=on?'block':'none';
        }
        function populateCalorieSettingsUI(){
            ensureCalorieData();const s=appData.settings.calories;
            const set=(id,v)=>{const e=document.getElementById(id);if(e)e.value=v;};
            const chk=(id,v)=>{const e=document.getElementById(id);if(e)e.checked=!!v;};
            set('calorie-settings-goal',s.dailyGoal||2200);set('calorie-goal-mode',s.goalMode||'maintain');set('calorie-macro-mode',s.macroGoalMode||'grams');
            set('calorie-settings-protein',s.macroGoalMode==='percent'?s.proteinPct:s.proteinGoal);set('calorie-settings-carbs',s.macroGoalMode==='percent'?s.carbsPct:s.carbsGoal);set('calorie-settings-fat',s.macroGoalMode==='percent'?s.fatPct:s.fatGoal);
            set('calorie-perfect-tolerance',s.perfectTolerance||100);chk('calorie-settings-macros',s.macrosEnabled);chk('calorie-settings-perfect',s.perfectDayRequired);chk('calorie-weekend-enabled',s.weekendBudgetEnabled);
            set('calorie-weekday-goal',s.weekdayGoal||s.dailyGoal);set('calorie-weekend-goal',s.weekendGoal||s.dailyGoal);
            const p=s.profile||{};set('calorie-profile-sex',p.sex||'female');set('calorie-profile-age',p.age||30);set('calorie-profile-height',p.height||170);set('calorie-profile-weight',p.weight||70);set('calorie-profile-activity',p.activity||1.375);
            toggleCalorieWeekendFields();setMacroGoalMode();
        }
        function calculateCalorieRecommendation(){
            const sex=document.getElementById('calorie-profile-sex').value,age=Number(document.getElementById('calorie-profile-age').value),height=Number(document.getElementById('calorie-profile-height').value),weight=Number(document.getElementById('calorie-profile-weight').value),activity=Number(document.getElementById('calorie-profile-activity').value);
            if(!(age>0&&height>0&&weight>0&&activity>0)) return alert('Bitte Alter, Größe, Gewicht und Aktivität vollständig ausfüllen.');
            const bmr=10*weight+6.25*height-5*age+(sex==='male'?5:-161),tdee=bmr*activity,mode=document.getElementById('calorie-goal-mode').value,adjust=mode==='lose'?-300:mode==='gain'?300:0,recommended=Math.max(1200,Math.round((tdee+adjust)/50)*50);
            document.getElementById('calorie-calculator-result').innerHTML=`BMR ≈ <strong>${Math.round(bmr)} kcal</strong> · TDEE ≈ <strong>${Math.round(tdee)} kcal</strong> · technischer Zielwert ≈ <strong>${recommended} kcal/Tag</strong>. <button type="button" class="calorie-today-btn" onclick="applyCalorieRecommendation(${recommended})">Übernehmen</button>`;
            const p=appData.settings.calories.profile;p.sex=sex;p.age=age;p.height=height;p.weight=weight;p.activity=activity;
        }
        function applyCalorieRecommendation(v){const e=document.getElementById('calorie-settings-goal');if(e)e.value=v;}
        function saveProfessionalCalorieSettings(){
            ensureCalorieData();const s=appData.settings.calories;
            const val=Math.max(500,Math.min(10000,Number(document.getElementById('calorie-settings-goal').value)||2200));
            s.dailyGoal=val;s.goalMode=document.getElementById('calorie-goal-mode').value||'maintain';s.macroGoalMode=document.getElementById('calorie-macro-mode').value||'grams';
            const a=Number(document.getElementById('calorie-settings-protein').value)||0,b=Number(document.getElementById('calorie-settings-carbs').value)||0,f=Number(document.getElementById('calorie-settings-fat').value)||0;
            if(s.macroGoalMode==='percent'){s.proteinPct=a;s.carbsPct=b;s.fatPct=f;}else{s.proteinGoal=a;s.carbsGoal=b;s.fatGoal=f;}
            s.perfectTolerance=Math.max(0,Math.min(500,Number(document.getElementById('calorie-perfect-tolerance').value)||100));
            s.macrosEnabled=!!document.getElementById('calorie-settings-macros').checked;s.perfectDayRequired=!!document.getElementById('calorie-settings-perfect').checked;s.weekendBudgetEnabled=!!document.getElementById('calorie-weekend-enabled').checked;
            s.weekdayGoal=Math.max(500,Number(document.getElementById('calorie-weekday-goal').value)||val);s.weekendGoal=Math.max(500,Number(document.getElementById('calorie-weekend-goal').value)||val);
            s.profile={sex:document.getElementById('calorie-profile-sex').value,age:Number(document.getElementById('calorie-profile-age').value)||30,height:Number(document.getElementById('calorie-profile-height').value)||170,weight:Number(document.getElementById('calorie-profile-weight').value)||70,activity:Number(document.getElementById('calorie-profile-activity').value)||1.375};
            save();syncCalorieMirror();populateCalorieSettingsUI();renderAll();
        }
        function saveCalorieSettings(){
            const goal=Math.max(500,Math.min(10000,Number(document.getElementById('setting-calorie-goal')?.value)||2200));
            appData.settings.calories.dailyGoal=goal;
            appData.settings.calories.macrosEnabled=!!document.getElementById('setting-calorie-macros')?.checked;
            appData.settings.calories.perfectDayRequired=!!document.getElementById('setting-calorie-perfect')?.checked;
            appData.settings.calories.overlayWeight=!!document.getElementById('setting-calorie-overlay')?.checked;
            appData.settings.calories.perfectTolerance=100;
            syncCalorieMirror();save();renderAll();
        }
        function toggleWeightCalorieOverlay(){
            appData.settings.calories.overlayWeight=!!document.getElementById('weight-calorie-overlay-toggle')?.checked;
            const setting=document.getElementById('setting-calorie-overlay');if(setting)setting.checked=appData.settings.calories.overlayWeight;
            save();renderWeightLineChart();
        }
        function renderCaloriesTab(){
            ensureCalorieData();
            const today=getLogicalDateStr();
            if(!calorieSelectedDate)calorieSelectedDate=today;
            renderCalorieDateHeader();
            const entries=getCalorieEntriesForDate(calorieSelectedDate),total=getCalorieTotalForDate(calorieSelectedDate),goal=getCalorieGoalForDate(calorieSelectedDate),status=getCalorieStatus(total,goal);
            const pct=Math.min(1,status.pct),deg=Math.round(pct*360),ring=document.getElementById('calorie-ring'),fill=document.getElementById('calorie-main-fill');
            if(ring)ring.style.background=`conic-gradient(${status.color} 0deg ${deg}deg,var(--bg-dark) ${deg}deg 360deg)`;
            if(fill){fill.style.width=`${Math.min(100,status.pct*100)}%`;fill.style.background=status.color;}
            const remain=goal-total;
            const q=(id,prop,val)=>{const e=document.getElementById(id);if(e)e[prop]=val;};
            q('calorie-status-label','textContent',status.label);q('calorie-remaining','textContent',remain>=0?`${Math.round(remain).toLocaleString('de-DE')} kcal übrig`:`${Math.abs(Math.round(remain)).toLocaleString('de-DE')} kcal über Ziel`);
            q('calorie-target-line','textContent',`${Math.round(total).toLocaleString('de-DE')} kcal gegessen · Ziel ${goal.toLocaleString('de-DE')} kcal`);
            q('calorie-ring-value','textContent',Math.round(total).toLocaleString('de-DE'));const st=document.getElementById('calorie-status-label');if(st)st.style.color=status.color;
            const inline=document.getElementById('calorie-inline-goal');if(inline)inline.value=goal;
            const grid=document.getElementById('calorie-meal-grid');
            if(grid)grid.innerHTML=Object.entries(CAL_MEALS).map(([key,m])=>{const mealTotal=entries.filter(e=>e.meal===key).reduce((a,e)=>a+(Number(e.calories)||0),0);return `<div class="meal-card"><div class="meal-card-head"><span class="meal-title">${m.icon} ${m.label}</span><span class="meal-total">${Math.round(mealTotal)} kcal</span></div><div class="quick-cal-row"><button class="quick-cal-btn" onclick="submitQuickFromCard('${key}',100)">+100</button><button class="quick-cal-btn" onclick="submitQuickFromCard('${key}',250)">+250</button><button class="quick-cal-btn" onclick="submitQuickFromCard('${key}',500)">+500</button></div><button class="quick-cal-btn" style="width:100%;margin-top:5px;" onclick="focusCalorieForm('${key}')">Detail</button></div>`}).join('');
            renderCalorieFoodChips();renderCalorieMacros();renderCalorieTodayList();renderCalorieWeek();renderCalorieWeightCorrelation();
            const mi=document.getElementById('macro-inputs');if(mi)mi.style.display=appData.settings.calories.macrosEnabled?'block':'none';
            const overlay=document.getElementById('weight-calorie-overlay-toggle');if(overlay)overlay.checked=!!appData.settings.calories.overlayWeight;
        }
        function focusCalorieForm(meal){const sel=document.getElementById('calorie-meal-select');if(sel)sel.value=meal||'snacks';document.getElementById('calorie-food-name')?.focus();}
        function escapeHtml(str){return String(str).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));}

        function updateDrawerStatus(){
            syncLevelFromXp();
            const level=Number(appData.level)||1;
            const info=getLevelProgress(appData.xp);
            const rank=getRankInfo(level);
            const ids={name:'drawer-level-name',xp:'drawer-xp-text',fill:'drawer-xp-fill',j:'drawer-jokers',s:'drawer-streak',e:'drawer-emote-count',a:'drawer-rank-icon'};
            const el=id=>document.getElementById(ids[id]);
            if(el('name')) el('name').textContent=`Lvl ${level} · ${rank.label}`;
            if(el('xp')) el('xp').textContent=level>=LOOPIE_MAX_LEVEL?'MAX / 1000':`${Math.floor(info.current)} / ${info.needed} XP`;
            if(el('fill')) el('fill').style.width=`${info.pct}%`;
            if(el('j')) el('j').textContent=`${appData.jokers||0} 🛡️`;
            if(el('s')) el('s').textContent=`${appData.streak||0} 🔥`;
            if(el('e')) el('e').textContent=`${appData.emotes?.length||0}/20`;
            if(el('a')) el('a').textContent=level>=901?'👑':level>=501?'💎':level>=251?'⚡':level>=101?'🔥':'🌱';
            document.querySelectorAll('.drawer-nav-btn').forEach(btn=>{btn.classList.toggle('active',btn.getAttribute('onclick')?.includes(`'${document.querySelector('.view.active')?.id?.replace('view-','')}'`));});
        }

        // ================= WEIGHT CORE ENGINE & HISTORY SYSTEM =================
        function addWeightLog() {
            const val = parseFloat(document.getElementById('weight-input').value);
            if(!Number.isFinite(val)||val<20||val>400) return alert('Bitte gib ein gültiges Gewicht zwischen 20 und 400 kg ein.');
            
            const now = new Date();
            const dateKey = formatDateLocal(now); 
            const label = now.toLocaleDateString('de-DE', {day: '2-digit', month: 'short'});
            appData.weight.push({ 
                dateKey: dateKey, 
                date: label, 
                value: val 
            });
            save(); 
            document.getElementById('weight-input').value = ''; 
            renderAll();
        }

        function saveWeightGoalSettings(){
            const mode=document.getElementById('weight-goal-mode')?.value||'maintain';
            const targetRaw=document.getElementById('weight-goal-target')?.value||'';
            const target=targetRaw===''?'':Number(targetRaw);
            if(target!==''&&(!Number.isFinite(target)||target<20||target>400)) return alert('Bitte gib ein Ziel zwischen 20 und 400 kg ein.');
            appData.settings.weightGoal={mode:['lose','maintain','gain'].includes(mode)?mode:'maintain',target};
            save();
            renderWeightGoal();
        }

        function renderWeightGoal(){
            const box=document.getElementById('weight-goal-summary');
            const modeEl=document.getElementById('weight-goal-mode');
            const targetEl=document.getElementById('weight-goal-target');
            if(!box||!modeEl||!targetEl) return;
            const goal=appData.settings?.weightGoal||{mode:'maintain',target:''};
            if(document.activeElement!==modeEl) modeEl.value=goal.mode||'maintain';
            if(document.activeElement!==targetEl) targetEl.value=goal.target||'';
            const logs=[...(Array.isArray(appData.weight)?appData.weight:[])].filter(item=>Number.isFinite(Number(item?.value))).sort((a,b)=>getWeightEntryDateKey(a).localeCompare(getWeightEntryDateKey(b)));
            if(!logs.length){ box.innerHTML='Trag eine Messung ein, damit Loopie deinen persönlichen Verlauf anzeigen kann.'; return; }
            const current=Number(logs[logs.length-1].value), start=Number(logs[0].value), target=Number(goal.target);
            const modeLabel=goal.mode==='lose'?'Abnehmen':goal.mode==='gain'?'Zunehmen':'Gewicht halten';
            const currentText=`Zuletzt: <strong>${current.toFixed(1)} kg</strong>`;
            if(!Number.isFinite(target)||target<=0){
                box.innerHTML=`${currentText} · Dein Fokus: <strong>${modeLabel}</strong>. Ein Zielgewicht kannst du jederzeit ergänzen.`;
                return;
            }
            if(goal.mode==='maintain'){
                const delta=current-target;
                const within=Math.abs(delta)<=0.8;
                const status=within?'Du liegst nahe an deinem Zielbereich.':delta>0?`${Math.abs(delta).toFixed(1)} kg über deinem Ziel.`:`${Math.abs(delta).toFixed(1)} kg unter deinem Ziel.`;
                box.innerHTML=`${currentText} · Ziel <strong>${target.toFixed(1)} kg</strong><br>${status}`;
                return;
            }
            const span=target-start;
            const validDirection=goal.mode==='lose'?span<0:span>0;
            if(!validDirection){
                box.innerHTML=`${currentText} · Ziel <strong>${target.toFixed(1)} kg</strong><br>Für ${modeLabel.toLowerCase()} sollte das Zielgewicht ${goal.mode==='lose'?'unter':'über'} deiner ersten Messung liegen.`;
                return;
            }
            const pct=Math.max(0,Math.min(100,Math.round(((current-start)/span)*100)));
            const remaining=Math.abs(target-current);
            const progressText=pct>=100?'Dein Zielgewicht ist erreicht.':`Noch ${remaining.toFixed(1)} kg bis zu deinem selbst gesetzten Ziel.`;
            box.innerHTML=`${currentText} · Ziel <strong>${target.toFixed(1)} kg</strong><br>${progressText}<div class="weight-goal-progress" role="progressbar" aria-label="Fortschritt zum Gewichtsziel" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>`;
        }

        function getWeightAnalysisScopeLabel() {
            const mode = document.getElementById('weightFilterType')?.value || appData.settings?.weightChart?.mode || 'lastN';
            if(mode === 'lastN') {
                const limit = Math.max(1, parseInt(document.getElementById('weightLimitSelect')?.value || appData.settings?.weightChart?.limit || 10,10));
                return `Letzte ${limit} Einträge`;
            }
            if(mode === 'month') {
                const value=document.getElementById('weightMonthPicker')?.value || appData.settings?.weightChart?.month || '';
                if(!value) return 'Gewählter Monat';
                const [year,month]=value.split('-');
                const d=new Date(Number(year),Number(month)-1,1);
                return d.toLocaleDateString('de-DE',{month:'long',year:'numeric'});
            }
            if(mode === 'year') {
                const year=document.getElementById('weightYearPicker')?.value || appData.settings?.weightChart?.year || '';
                return year ? `Jahr ${year}` : 'Gewähltes Jahr';
            }
            return 'Gesamte Historie';
        }

        function renderWeightAnalysisModule() {
            const grid=document.getElementById('weight-analysis-grid');
            if(!grid) return;

            const logs=getFilteredWeightLogs().filter(w=>Number.isFinite(Number(w.value)));
            if(!logs.length) {
                grid.innerHTML=`
                    <div class="card" style="grid-column:1/-1; text-align:center; color:var(--text-mut); font-size:13px; width:100%; margin:0;">
                        <div style="font-size:24px;margin-bottom:6px;">⚖️</div>
                        <strong style="display:block;color:var(--text-main);margin-bottom:4px;">Noch keine Daten in diesem Zeitraum</strong>
                        <span>Die Analyse passt sich automatisch an den aktuell gewählten Graph-Zeitraum an.</span>
                    </div>`;
                return;
            }

            const values=logs.map(w=>Number(w.value));
            const startValue=values[0];
            const current=values[values.length-1];
            const diff=current-startValue;
            const avg=values.reduce((a,b)=>a+b,0)/values.length;
            const max=Math.max(...values);
            const min=Math.min(...values);
            const range=max-min;
            const changePct=startValue!==0 ? (diff/startValue)*100 : 0;

            let trendLabel='Stabil', trendIcon='↔️', trendColor='var(--text-main)', trendClass='';
            if(diff < -0.05) { trendLabel='Leichter Abwärtstrend'; trendIcon='↘️'; trendColor='#10b981'; trendClass='good'; }
            else if(diff > 0.05) { trendLabel='Leichter Aufwärtstrend'; trendIcon='↗️'; trendColor='#ef4444'; trendClass='warn'; }

            const lastKey=getWeightEntryDateKey(logs[logs.length-1]);
            let lastDateText=logs[logs.length-1].date || lastKey || '—';
            if(lastKey) {
                const d=new Date(`${lastKey}T12:00:00`);
                if(!isNaN(d.getTime())) lastDateText=d.toLocaleDateString('de-DE',{day:'2-digit',month:'short',year:'numeric'});
            }

            const firstKey=getWeightEntryDateKey(logs[0]);
            let periodText=getWeightAnalysisScopeLabel();
            if(firstKey && lastKey && firstKey!==lastKey) {
                const d1=new Date(`${firstKey}T12:00:00`), d2=new Date(`${lastKey}T12:00:00`);
                if(!isNaN(d1.getTime()) && !isNaN(d2.getTime())) {
                    periodText += ` · ${d1.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'2-digit'})} – ${d2.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'2-digit'})}`;
                }
            }

            const signedDiff=`${diff>=0?'+':''}${diff.toFixed(1)} kg`;
            const signedPct=`${changePct>=0?'+':''}${changePct.toFixed(1)}%`;

            grid.innerHTML=`
                <div class="weight-analysis-highlight ${trendClass}">
                    <div class="weight-analysis-highlight-title">
                        <span>${trendIcon} ${trendLabel}</span>
                        <span style="font-size:10px;color:var(--text-mut);font-weight:600;">${periodText}</span>
                    </div>
                    <div class="weight-analysis-highlight-text">
                        Von <strong style="color:var(--text-main);">${startValue.toFixed(1)} kg</strong> auf
                        <strong style="color:${trendColor};">${current.toFixed(1)} kg</strong>
                        · Veränderung <strong style="color:${trendColor};">${signedDiff}</strong> (${signedPct})
                        · letzte Messung: ${lastDateText}
                    </div>
                </div>

                <div class="stat-mini weight-analysis-card">
                    <span class="weight-analysis-label">Aktuell</span>
                    <strong class="weight-analysis-value">${current.toFixed(1)} kg</strong>
                    <span class="weight-analysis-sub">Letzter Messwert</span>
                </div>
                <div class="stat-mini weight-analysis-card ${trendClass}">
                    <span class="weight-analysis-label">Veränderung</span>
                    <strong class="weight-analysis-value" style="color:${trendColor};">${signedDiff}</strong>
                    <span class="weight-analysis-sub">seit Beginn des Zeitraums</span>
                </div>
                <div class="stat-mini weight-analysis-card">
                    <span class="weight-analysis-label">Durchschnitt</span>
                    <strong class="weight-analysis-value">${avg.toFixed(1)} kg</strong>
                    <span class="weight-analysis-sub">über ${values.length} Messung${values.length===1?'':'en'}</span>
                </div>
                <div class="stat-mini weight-analysis-card">
                    <span class="weight-analysis-label">Spanne</span>
                    <strong class="weight-analysis-value">${range.toFixed(1)} kg</strong>
                    <span class="weight-analysis-sub">${min.toFixed(1)} – ${max.toFixed(1)} kg</span>
                </div>
                <div class="stat-mini weight-analysis-card good">
                    <span class="weight-analysis-label">Tiefster Wert</span>
                    <strong class="weight-analysis-value">${min.toFixed(1)} kg</strong>
                    <span class="weight-analysis-sub">im ausgewählten Zeitraum</span>
                </div>
                <div class="stat-mini weight-analysis-card warn">
                    <span class="weight-analysis-label">Höchster Wert</span>
                    <strong class="weight-analysis-value">${max.toFixed(1)} kg</strong>
                    <span class="weight-analysis-sub">im ausgewählten Zeitraum</span>
                </div>
                <div class="stat-mini weight-analysis-card">
                    <span class="weight-analysis-label">Messungen</span>
                    <strong class="weight-analysis-value">${values.length}</strong>
                    <span class="weight-analysis-sub">für diese Graph-Ansicht</span>
                </div>`;
        }
        function renderWeightHistoryLists() {
            const recentList = document.getElementById('weight-recent-list');
            const select = document.getElementById('weight-history-month-select');
            
            if(!recentList) return;

            const allLogs = [...appData.weight];
            const recentLogs = allLogs.slice(-30).reverse();
            const archiveLogs = allLogs.slice(0, Math.max(0, allLogs.length - 30));

            if(recentLogs.length === 0) {
                recentList.innerHTML = '<p style="color:var(--text-mut); font-size:13px; text-align:center; padding:10px;">Noch keine Gewichtsdaten erfasst.</p>';
            } else {
                recentList.innerHTML = recentLogs.map(l => `
                    <div style="display:flex; justify-content:between; padding:8px 0; border-bottom:1px solid var(--panel-brd); font-size:13px;">
                        <span style="color:var(--text-mut);">${l.date}</span>
                        <strong style="color:var(--text-main); margin-left: auto;">${l.value.toFixed(1)} kg</strong>
                    </div>
                `).join('');
            }

            const prevSelected = select ? select.value : '';
            if(select) {
                const monthsMap = {};
                archiveLogs.forEach(l => {
                    let key = l.dateKey ? l.dateKey.substring(0, 7) : 'legacy';
                    monthsMap[key] = true;
                });
                const uniqueMonths = Object.keys(monthsMap).sort().reverse();

                if(uniqueMonths.length === 0) {
                    select.innerHTML = '<option value="">Keine Archivdaten vorhanden</option>';
                } else {
                    select.innerHTML = uniqueMonths.map(m => {
                        if(m === 'legacy') return '<option value="legacy">Ältere Einträge</option>';
                        const [year, month] = m.split('-');
                        const dObj = new Date(parseInt(year), parseInt(month) - 1, 1);
                        return `<option value="${m}">${dObj.toLocaleDateString('de-DE', {month:'long', year:'numeric'})}</option>`;
                    }).join('');
                    if(prevSelected && select.querySelector(`option[value="${prevSelected}"]`)) {
                        select.value = prevSelected;
                    }
                }
            }

            renderWeightHistoryArchiv();
        }

        function renderWeightHistoryArchiv() {
            const select = document.getElementById('weight-history-month-select');
            const archiveList = document.getElementById('weight-archive-list');
            if(!archiveList || !select) return;

            const allLogs = [...appData.weight];
            const archiveLogs = allLogs.slice(0, Math.max(0, allLogs.length - 30));
            const selectedMonth = select.value;

            if(!selectedMonth || archiveLogs.length === 0) {
                archiveList.innerHTML = '<p style="color:var(--text-mut); font-size:13px; text-align:center; padding:10px;">Archiv leer.</p>';
                return;
            }

            const filtered = archiveLogs.filter(l => {
                let mKey = l.dateKey ? l.dateKey.substring(0, 7) : 'legacy';
                return mKey === selectedMonth;
            }).reverse();
            if(filtered.length === 0) {
                archiveList.innerHTML = '<p style="color:var(--text-mut); font-size:13px; text-align:center; padding:10px;">Keine Einträge für diesen Zeitraum.</p>';
            } else {
                archiveList.innerHTML = filtered.map(l => `
                    <div style="display:flex; justify-content:between; padding:8px 0; border-bottom:1px solid var(--panel-brd); font-size:13px;">
                        <span style="color:var(--text-mut);">${l.date}</span>
                        <strong style="color:var(--text-main); margin-left:auto;">${l.value.toFixed(1)} kg</strong>
                    </div>
                `).join('');
            }
        }

        // ================= WEIGHT GRAPH FILTER =================
        // Die Filter steuern ausschließlich die Darstellung des Graphen.
        // Die gespeicherten Gewichtsdaten in appData.weight bleiben unverändert.
        function getWeightEntryDateKey(entry) {
            if (!entry) return '';
            if (entry.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(entry.dateKey)) return entry.dateKey;

            // Falls ein älterer Eintrag nur ein Datum besitzt, versuchen wir,
            // daraus einen vergleichbaren Schlüssel zu bilden. Wenn das nicht
            // möglich ist, wird der Eintrag für Monats-/Jahresfilter ignoriert.
            if (entry.timestamp) {
                const d = new Date(entry.timestamp);
                if (!isNaN(d.getTime())) return formatDateLocal(d);
            }
            return '';
        }

        function getFilteredWeightLogs() {
            const entries=(Array.isArray(appData.weight)?[...appData.weight]:[])
                .filter(entry=>entry && Number.isFinite(Number(entry.value)));
            entries.sort((a,b)=>{
                const da=getWeightEntryDateKey(a), db=getWeightEntryDateKey(b);
                if(da && db && da!==db) return da.localeCompare(db);
                if(a.timestamp && b.timestamp) return Number(a.timestamp)-Number(b.timestamp);
                return 0;
            });

            const typeEl = document.getElementById('weightFilterType');
            const filterType = typeEl ? typeEl.value : (appData.settings?.weightChart?.mode || 'lastN');
            const settings = appData.settings?.weightChart || {};

            if (filterType === 'all') return entries;

            if (filterType === 'lastN') {
                const input = document.getElementById('weightLimitSelect');
                const limit = Math.max(1, parseInt(input?.value || settings.limit || 10, 10));
                return entries.slice(-limit);
            }

            if (filterType === 'month') {
                const selectedMonth = document.getElementById('weightMonthPicker')?.value || settings.month;
                if (!selectedMonth) return entries;
                return entries.filter(entry => getWeightEntryDateKey(entry).startsWith(selectedMonth));
            }

            if (filterType === 'year') {
                const selectedYear = document.getElementById('weightYearPicker')?.value || settings.year;
                if (!selectedYear) return entries;
                return entries.filter(entry => getWeightEntryDateKey(entry).startsWith(String(selectedYear)));
            }

            return entries;
        }

        function saveWeightChartFilterSettings() {
            if (!appData.settings) appData.settings = {};
            if (!appData.settings.weightChart) appData.settings.weightChart = {};

            const mode = document.getElementById('weightFilterType')?.value || 'lastN';
            const limit = Math.max(1, parseInt(document.getElementById('weightLimitSelect')?.value || '10', 10));
            const month = document.getElementById('weightMonthPicker')?.value || '';
            const year = document.getElementById('weightYearPicker')?.value || '';

            appData.settings.weightChart = { mode, limit, month, year };
            save();
        }

        function initializeWeightChartFilters() {
            const now = new Date();
            const currentMonth = formatDateLocal(now).slice(0, 7);
            const currentYear = String(now.getFullYear());
            const settings = appData.settings?.weightChart || { mode: 'lastN', limit: 10, month: '', year: '' };

            const type = document.getElementById('weightFilterType');
            const limit = document.getElementById('weightLimitSelect');
            const month = document.getElementById('weightMonthPicker');
            const year = document.getElementById('weightYearPicker');

            if (type) type.value = settings.mode || 'lastN';
            if (limit) limit.value = String(Math.max(1, parseInt(settings.limit || 10, 10)));
            if (month) month.value = settings.month || currentMonth;
            if (year) year.value = settings.year || currentYear;

            toggleWeightFilterOptions(false);
        }

        // Blendet die passenden Eingabefelder je nach gewähltem Filter-Typ ein/aus.
        function toggleWeightFilterOptions(shouldSave = true) {
            const filterType = document.getElementById('weightFilterType')?.value || 'lastN';
            const lastN = document.getElementById('filterLastNGroup');
            const month = document.getElementById('filterMonthGroup');
            const year = document.getElementById('filterYearGroup');

            if (lastN) lastN.style.display = filterType === 'lastN' ? '' : 'none';
            if (month) month.style.display = filterType === 'month' ? '' : 'none';
            if (year) year.style.display = filterType === 'year' ? '' : 'none';

            if (shouldSave) saveWeightChartFilterSettings();
            renderWeightLineChart();
        }

        function renderWeightLineChart() {
            const svg=document.getElementById('weight-line-svg');
            if(!svg) return;
            svg.innerHTML='';

            const allLogs=Array.isArray(appData.weight)?appData.weight:[];
            const logs=getFilteredWeightLogs();
            const info=document.getElementById('weight-filter-info');

            if(info) {
                const totalValid=allLogs.filter(l=>Number.isFinite(Number(l?.value))).length;
                info.textContent=`${getWeightAnalysisScopeLabel()} · ${logs.length} von ${totalValid} Messungen angezeigt`;
            }
            if(!allLogs.length) {
                svg.innerHTML=`<text x="200" y="90" text-anchor="middle" fill="var(--text-mut)" font-size="12">Keine Gewichtsdaten</text>`;
                return;
            }
            if(!logs.length) {
                svg.innerHTML=`<text x="200" y="90" text-anchor="middle" fill="var(--text-mut)" font-size="12">Keine Einträge für diesen Zeitraum</text>`;
                return;
            }

            const values=logs.map(l=>Number(l.value));
            if(!values.length) {
                svg.innerHTML=`<text x="200" y="90" text-anchor="middle" fill="var(--text-mut)" font-size="12">Keine gültigen Gewichtsdaten</text>`;
                return;
            }

            let minVal=Math.min(...values), maxVal=Math.max(...values);
            if(minVal===maxVal) {
                const pad=Math.max(1,minVal*0.03);
                minVal-=pad; maxVal+=pad;
            } else {
                const b=Math.max(0.8,(maxVal-minVal)*0.18);
                minVal-=b; maxVal+=b;
            }

            const w=400,h=180,pL=42,pR=15,pT=20,pB=31;
            const gW=w-pL-pR,gH=h-pT-pB;

            for(let i=0;i<=3;i++) {
                const yV=maxVal-((maxVal-minVal)/3)*i;
                const yP=pT+(gH/3)*i;
                svg.innerHTML+=`<line x1="${pL}" y1="${yP}" x2="${w-pR}" y2="${yP}" class="weight-chart-grid-line" />
                    <text x="${pL-8}" y="${yP+3}" text-anchor="end" class="weight-chart-axis-text">${yV.toFixed(1)}</text>`;
            }

            const denominator=maxVal-minVal||1;
            const showCalories=!!appData.settings?.calories?.overlayWeight;
            const calorieByDate={};
            if(showCalories) {
                (appData.calories?.entries||[]).forEach(e=>{
                    const dk=e.dateKey || '';
                    if(!dk) return;
                    if(!calorieByDate[dk]) calorieByDate[dk]=[];
                    calorieByDate[dk].push(Number(e.calories)||0);
                });
            }
            const calorieDailyAvg={};
            Object.keys(calorieByDate).forEach(k=>{
                const arr=calorieByDate[k]; calorieDailyAvg[k]=arr.length ? arr.reduce((a,b)=>a+b,0)/arr.length : 0;
            });

            const pts=logs.map((log,i)=>{
                const value=Number(log.value);
                const x=logs.length>1?pL+(gW/(logs.length-1))*i:pL+gW/2;
                const y=pT+gH*(1-(value-minVal)/denominator);
                const dKey=getWeightEntryDateKey(log);
                let dateLabel=log.date||dKey||'—';
                if(dKey) {
                    const d=new Date(`${dKey}T12:00:00`);
                    if(!isNaN(d.getTime())) dateLabel=d.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit'});
                }
                return {x,y,d:dateLabel,v:value};
            });

            if(pts.length>1) {
                svg.innerHTML+=`<path d="M ${pts[0].x} ${pts[0].y} ${pts.slice(1).map(p=>`L ${p.x} ${p.y}`).join(' ')}" fill="none" stroke="var(--chart-line)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />`;
            }

            if(showCalories) {
                const calVals=logs.map(l=>calorieDailyAvg[getWeightEntryDateKey(l)]).filter(v=>Number.isFinite(v));
                if(calVals.length) {
                    let cMin=Math.min(...calVals), cMax=Math.max(...calVals);
                    if(cMin===cMax) { const cp=Math.max(200,cMin*.08); cMin=Math.max(0,cMin-cp); cMax+=cp; }
                    else { const cp=Math.max(100,(cMax-cMin)*.15); cMin=Math.max(0,cMin-cp); cMax+=cp; }
                    const cDen=cMax-cMin||1;
                    const cPts=logs.map((log,i)=>{
                        const v=calorieDailyAvg[getWeightEntryDateKey(log)];
                        const x=logs.length>1?pL+(gW/(logs.length-1))*i:pL+gW/2;
                        const y=pT+gH*(1-(v-cMin)/cDen);
                        return {x,y,v};
                    });
                    svg.innerHTML+=`<path d="M ${cPts[0].x} ${cPts[0].y} ${cPts.slice(1).map(p=>`L ${p.x} ${p.y}`).join(' ')}" fill="none" stroke="#f59e0b" stroke-width="2.5" stroke-dasharray="6 4" stroke-linecap="round" opacity=".9" />`;
                    const rightSteps=2;
                    for(let i=0;i<=rightSteps;i++){
                        const v=cMax-((cMax-cMin)/rightSteps)*i, y=pT+(gH/rightSteps)*i;
                        svg.innerHTML+=`<text x="${w-2}" y="${y+3}" text-anchor="end" fill="#f59e0b" font-size="8" font-weight="700">${Math.round(v)} kcal</text>`;
                    }
                    svg.innerHTML+=`<text x="${w-15}" y="12" text-anchor="end" fill="#f59e0b" font-size="9" font-weight="800">Ø kcal</text>`;
                }
            }

            const labelStep=logs.length<=5?1:Math.ceil(logs.length/6);
            pts.forEach((p,i)=>{
                svg.innerHTML+=`<circle cx="${p.x}" cy="${p.y}" r="4" fill="var(--bg-dark)" stroke="var(--chart-line)" stroke-width="3" />
                    <text x="${p.x}" y="${p.y-10}" text-anchor="middle" fill="var(--text-main)" font-size="10" font-weight="bold">${p.v.toFixed(1)}</text>`;
                if(i%labelStep===0 || i===pts.length-1) {
                    svg.innerHTML+=`<text x="${p.x}" y="${h-pB+18}" text-anchor="middle" class="weight-chart-axis-text">${p.d}</text>`;
                }
            });
        }
        // ================= SETTINGS & CUSTOM COLORS =================
        function setupCustomColorPickers() {
            const bgPicker = document.getElementById('bg-color-picker');
            const acPicker = document.getElementById('accent-color-picker');
            if(!bgPicker || !acPicker) return;
            bgPicker.innerHTML = '';
            acPicker.innerHTML = '';
            colorPalette.forEach(c => {
                const bgDot = document.createElement('div');
                bgDot.className = `color-dot ${appData.settings.customBg === c ? 'active' : ''}`;
                bgDot.style.backgroundColor = c;
                bgDot.onclick = () => { appData.settings.customBg = c; save(); setupCustomColorPickers(); applyThemeSetting(); };
                bgPicker.appendChild(bgDot);

                const acDot = document.createElement('div');
                acDot.className = `color-dot ${appData.settings.customAccent === c ? 'active' : ''}`;
                acDot.style.backgroundColor = c;
                acDot.onclick = () => { appData.settings.customAccent = c; save(); setupCustomColorPickers(); applyThemeSetting(); };
                acPicker.appendChild(acDot);
            });
        }

        function applyThemeSetting() { 
            const t = document.getElementById('setting-theme').value;
            document.body.className = t; 
            appData.settings.theme = t; 

            if (appData.settings.customBg) {
                document.body.style.setProperty('--bg-dark', appData.settings.customBg);
            } else {
                document.body.style.removeProperty('--bg-dark');
            }
            
            if (appData.settings.customAccent) {
                document.body.style.setProperty('--accent', appData.settings.customAccent);
                document.body.style.setProperty('--chart-line', appData.settings.customAccent);
            } else {
                document.body.style.removeProperty('--accent');
                document.body.style.removeProperty('--chart-line');
            }
            save();
        }

        function resetCustomColors() {
            appData.settings.customBg = null;
            appData.settings.customAccent = null;
            save(); setupCustomColorPickers(); applyThemeSetting();
        }

        function saveSettings() { appData.settings.resetTime = parseInt(document.getElementById('setting-reset-time').value); save(); renderAll(); }
        function clearAllData() { if(confirm('Sicher, dass du ALLES löschen willst?')) { localStorage.removeItem(loopieStorageKey('coreHabitDataPro'));
            location.reload(); } }
        
        function showMilestoneToast(title,message) {
            const existing=document.getElementById('milestone-toast');
            if(existing) existing.remove();
            const toast=document.createElement('div');
            toast.id='milestone-toast';
            toast.style.cssText=`position:fixed;left:50%;top:18%;transform:translateX(-50%) scale(.92);width:min(90vw,360px);background:var(--panel-bg);color:var(--text-main);border:1px solid rgba(245,158,11,.45);border-radius:18px;padding:16px;box-shadow:0 18px 50px rgba(0,0,0,.35);z-index:1100;text-align:center;opacity:0;transition:opacity .2s ease,transform .2s ease;`;
            toast.innerHTML=`<div style="font-size:28px;margin-bottom:6px;">🏆</div><div style="font-size:16px;font-weight:800;">${title}</div><div style="font-size:12px;color:var(--text-mut);margin-top:5px;line-height:1.4;">${message}</div>`;
            document.body.appendChild(toast);
            requestAnimationFrame(()=>{
                toast.style.opacity='1';
                toast.style.transform='translateX(-50%) scale(1)';
            });
            setTimeout(()=>{
                toast.style.opacity='0';
                toast.style.transform='translateX(-50%) scale(.96)';
                setTimeout(()=>toast.remove(),220);
            },2600);
        }

        function triggerConfetti() {
            const canvas = document.getElementById('confetti');
            if(!canvas) return;
            const ctx = canvas.getContext('2d');
            canvas.width = window.innerWidth; canvas.height = window.innerHeight; canvas.style.display = 'block';
            let p = Array.from({length: 60}, () => ({ x: Math.random() * canvas.width, y: Math.random() * canvas.height - canvas.height, r: Math.random() * 5 + 3, d: Math.random() * canvas.height, color: colorPalette[Math.floor(Math.random() * colorPalette.length)], tilt: Math.random() * 10 - 5 }));
            function draw() {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                p.forEach(pr => { ctx.beginPath(); ctx.lineWidth = pr.r; ctx.strokeStyle = pr.color; ctx.moveTo(pr.x + pr.tilt + pr.r/2, pr.y); ctx.lineTo(pr.x + pr.tilt, pr.y + pr.tilt + pr.r/2); ctx.stroke(); });
                let active = false; p.forEach(pr => { pr.y += Math.cos(pr.d) + 1 + pr.r/2; if (pr.y < canvas.height) active = true; });
                if(active) requestAnimationFrame(draw); else canvas.style.display = 'none';
            }
            draw();
        }

        function setTransferStatus(message){
            const el=document.getElementById('transfer-status');
            if(el) el.textContent=message;
        }
        function waitForTransferIce(peer,timeoutMs=15000){
            if(peer.iceGatheringState==='complete') return Promise.resolve(true);
            return new Promise(resolve=>{
                let finished=false;
                const done=value=>{ if(finished) return; finished=true; clearTimeout(timer); peer.removeEventListener('icegatheringstatechange',check); resolve(value); };
                const check=()=>{ if(peer.iceGatheringState==='complete') done(true); };
                const timer=setTimeout(()=>done(false),timeoutMs);
                peer.addEventListener('icegatheringstatechange',check);
            });
        }
        function transferSignalText(peer){
            return JSON.stringify({app:'loopie-transfer',version:1,type:peer.localDescription.type,sdp:peer.localDescription.sdp});
        }
        function readTransferSignal(fieldId,expectedType){
            const raw=document.getElementById(fieldId)?.value?.trim()||'';
            if(!raw) throw new Error('Bitte füge zuerst den Verbindungscode ein.');
            if(raw.length>100000) throw new Error('Der Verbindungscode ist unerwartet lang.');
            let signal;
            try{ signal=JSON.parse(raw); }catch(_){ throw new Error('Der Code ist kein gültiger Loopie-Verbindungscode.'); }
            if(signal.app!=='loopie-transfer'||signal.version!==1||signal.type!==expectedType||typeof signal.sdp!=='string') throw new Error('Dieser Code passt nicht zu diesem Schritt. Prüfe, ob Angebot und Antwort vertauscht sind.');
            return {type:signal.type,sdp:signal.sdp};
        }
        function configureTransferChannel(channel){
            localTransferChannel=channel;
            channel.onopen=()=>{
                setTransferStatus('Direkt verbunden. Loopie überträgt die Daten verschlüsselt zwischen den Geräten.');
                if(localTransferRole==='send') sendLocalTransferData(channel).catch(error=>setTransferStatus(`Übertragung fehlgeschlagen: ${error.message}`));
            };
            channel.onclose=()=>setTransferStatus('Direktverbindung geschlossen.');
            channel.onerror=()=>setTransferStatus('Die Verbindung wurde unterbrochen. Prüfe das WLAN und versuche es erneut.');
            if(localTransferRole==='receive') channel.onmessage=handleTransferMessage;
        }
        function waitForTransferBuffer(channel){
            if(channel.bufferedAmount<128000) return Promise.resolve();
            return new Promise(resolve=>{
                channel.bufferedAmountLowThreshold=48000;
                channel.onbufferedamountlow=()=>{ channel.onbufferedamountlow=null; resolve(); };
            });
        }
        async function sendLocalTransferData(channel){
            save();
            const payload=JSON.stringify({app:'loopie-data',version:1,data:appData});
            const chunks=[];
            for(let i=0;i<payload.length;i+=8000) chunks.push(payload.slice(i,i+8000));
            channel.send(JSON.stringify({kind:'start',count:chunks.length}));
            for(let i=0;i<chunks.length;i++){
                await waitForTransferBuffer(channel);
                channel.send(JSON.stringify({kind:'chunk',index:i,data:chunks[i]}));
            }
            channel.send(JSON.stringify({kind:'end'}));
            setTransferStatus('Daten gesendet. Auf dem Empfängergerät kann der Import jetzt bewusst bestätigt werden.');
        }
        function handleTransferMessage(event){
            let message;
            try{ message=JSON.parse(event.data); }catch(_){ setTransferStatus('Die empfangenen Daten konnten nicht gelesen werden.'); return; }
            if(message.kind==='start'){
                if(!Number.isInteger(message.count)||message.count<1||message.count>20000){ setTransferStatus('Die Übertragung hat eine ungültige Größe.'); return; }
                transferExpectedChunks=message.count; transferChunkBuffer=new Array(message.count);
                setTransferStatus('Daten werden direkt empfangen …');
                return;
            }
            if(message.kind==='chunk'&&transferChunkBuffer&&Number.isInteger(message.index)&&message.index>=0&&message.index<transferExpectedChunks){
                transferChunkBuffer[message.index]=message.data;
                return;
            }
            if(message.kind==='end'&&transferChunkBuffer){
                try{
                    if(transferChunkBuffer.some(part=>typeof part!=='string')) throw new Error('Ein Teil der Daten fehlt.');
                    const packet=JSON.parse(transferChunkBuffer.join(''));
                    const data=packet?.data;
                    if(packet.app!=='loopie-data'||packet.version!==1||!data||!Array.isArray(data.habits)||!data.history||typeof data.history!=='object'||Array.isArray(data.history)) throw new Error('Das Datenformat ist ungültig.');
                    pendingTransferData=data;
                    const weightCount=Array.isArray(data.weight)?data.weight.length:0;
                    const foodCount=Array.isArray(data.calories?.entries)?data.calories.entries.length:0;
                    const summary=document.getElementById('transfer-receive-summary');
                    if(summary) summary.textContent=`Empfangen: ${data.habits.length} Gewohnheiten, ${Object.keys(data.history).length} protokollierte Tage, ${weightCount} Gewichtseinträge und ${foodCount} Ernährungseinträge. Die Übernahme ersetzt die Loopie-Daten dieses Browsers.`;
                    document.getElementById('transfer-receive-confirm').hidden=false;
                    setTransferStatus('Übertragung abgeschlossen. Prüfe die Zusammenfassung und bestätige den Import auf dem Empfängergerät.');
                }catch(error){ setTransferStatus(`Importdaten sind ungültig: ${error.message}`); }
                transferChunkBuffer=null; transferExpectedChunks=0;
            }
        }
        async function startLocalTransfer(role){
            closeLocalTransfer(false);
            const sendPanel=document.getElementById('transfer-send-panel'), receivePanel=document.getElementById('transfer-receive-panel'), confirmPanel=document.getElementById('transfer-receive-confirm');
            if(sendPanel) sendPanel.hidden=role!=='send';
            if(receivePanel) receivePanel.hidden=role!=='receive';
            if(confirmPanel) confirmPanel.hidden=true;
            if(!window.isSecureContext||typeof RTCPeerConnection==='undefined'){
                setTransferStatus('Direktübertragung braucht eine HTTPS-Adresse und einen Browser mit WebRTC. Nutze sonst den Backup-Download.');
                return;
            }
            localTransferRole=role;
            const peer=new RTCPeerConnection({iceServers:[]}); localTransferPeer=peer;
            peer.onconnectionstatechange=()=>{
                if(['failed','disconnected'].includes(peer.connectionState)) setTransferStatus('Keine Direktverbindung. Beide Geräte müssen im selben WLAN sein; manche Router blockieren Geräteverbindungen.');
            };
            if(role==='receive') peer.ondatachannel=event=>configureTransferChannel(event.channel);
            try{
                if(role==='send'){
                    configureTransferChannel(peer.createDataChannel('loopie-transfer',{ordered:true}));
                    const offer=await peer.createOffer(); await peer.setLocalDescription(offer);
                    setTransferStatus('Verbindungscode wird erstellt …');
                    if(!await waitForTransferIce(peer)) throw new Error('WLAN-Kandidaten konnten nicht gesammelt werden. Prüfe die Verbindung und starte erneut.');
                    document.getElementById('transfer-offer-code').value=transferSignalText(peer);
                    setTransferStatus('Gib den Verbindungscode an das Empfängergerät. Danach kommt dort ein Antwortcode zurück.');
                }else{
                    document.getElementById('transfer-answer-code').value='';
                    setTransferStatus('Füge nun den Verbindungscode vom Sender ein.');
                }
            }catch(error){ setTransferStatus(error.message||'Die Direktverbindung konnte nicht vorbereitet werden.'); }
        }
        async function answerLocalTransfer(){
            try{
                if(!localTransferPeer||localTransferRole!=='receive') throw new Error('Starte zuerst auf diesem Gerät den Empfang.');
                const offer=readTransferSignal('transfer-offer-input','offer');
                await localTransferPeer.setRemoteDescription(offer);
                const answer=await localTransferPeer.createAnswer(); await localTransferPeer.setLocalDescription(answer);
                setTransferStatus('Antwortcode wird erstellt …');
                if(!await waitForTransferIce(localTransferPeer)) throw new Error('WLAN-Kandidaten konnten nicht gesammelt werden. Prüfe die Verbindung und starte erneut.');
                document.getElementById('transfer-answer-code').value=transferSignalText(localTransferPeer);
                setTransferStatus('Gib den Antwortcode an das Sendergerät. Warte anschließend auf die direkte Übertragung.');
            }catch(error){ setTransferStatus(error.message||'Der Verbindungscode konnte nicht beantwortet werden.'); }
        }
        async function connectLocalTransfer(){
            try{
                if(!localTransferPeer||localTransferRole!=='send') throw new Error('Starte zuerst auf diesem Gerät den Versand.');
                const answer=readTransferSignal('transfer-answer-input','answer');
                await localTransferPeer.setRemoteDescription(answer);
                setTransferStatus('Antwort angenommen. Stelle die direkte Verbindung her …');
            }catch(error){ setTransferStatus(error.message||'Der Antwortcode konnte nicht gelesen werden.'); }
        }
        async function copyTransferCode(fieldId){
            const field=document.getElementById(fieldId), value=field?.value||'';
            if(!value){ setTransferStatus('Es gibt noch keinen Verbindungscode zum Kopieren.'); return; }
            try{ await navigator.clipboard.writeText(value); setTransferStatus('Verbindungscode kopiert. Teile ihn nur mit dem gewünschten Empfängergerät.'); }
            catch(_){ field.focus(); field.select(); setTransferStatus('Markiere den Code im Feld und kopiere ihn manuell.'); }
        }
        function applyLocalTransfer(){
            if(!pendingTransferData) return;
            if(!confirm('Die vorhandenen Loopie-Daten in diesem Browser werden durch den empfangenen Stand ersetzt. Auf anderem Gerät gespeicherte Daten bleiben davon unberührt. Jetzt übernehmen?')) return;
            try{
                localStorage.setItem(loopieStorageKey('coreHabitDataPro'),JSON.stringify(pendingTransferData));
                localStorage.setItem(loopieStorageKey('loopie_calorie_entries'),JSON.stringify(pendingTransferData.calories?.entries||[]));
                setTransferStatus('Daten übernommen. Loopie lädt mit dem übertragenen Stand neu …');
                pendingTransferData=null;
                setTimeout(()=>window.location.reload(),350);
            }catch(error){ setTransferStatus(`Daten konnten nicht gespeichert werden: ${error.message}`); }
        }
        function closeLocalTransfer(resetPanels=true){
            if(localTransferPeer){ localTransferPeer.ondatachannel=null; localTransferPeer.close(); }
            localTransferPeer=null; localTransferRole=null; localTransferChannel=null;
            transferChunkBuffer=null; transferExpectedChunks=0; pendingTransferData=null;
            if(resetPanels){
                ['transfer-send-panel','transfer-receive-panel','transfer-receive-confirm'].forEach(id=>{const el=document.getElementById(id);if(el)el.hidden=true;});
                ['transfer-offer-code','transfer-answer-input','transfer-offer-input','transfer-answer-code'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
                setTransferStatus('Verbindung geschlossen. Wähle zum Start eines neuen Transfers eine Rolle.');
            }
        }

        /* =========================================
           LOOPIE BACKUP SYSTEM (EXPORT & IMPORT)
           ========================================= */
        function exportLoopieBackup() {
            try {
                syncCalorieMirror();
                save();
                const parsed=JSON.parse(localStorage.getItem(loopieStorageKey('coreHabitDataPro'))||'{}');
                // Die vollständige appData-Struktur enthält jetzt auch Tagebuch, Speisen-Datenbank und Ziele.
                parsed.calorieStorageKey='loopie_calorie_entries';
                parsed.calorieEntriesMirror=appData.calories?.entries||[];
                parsed.calorieFoodDatabase=appData.calories?.foodDatabase||[];
                parsed.calorieSettings=appData.settings?.calories||{};
                const blob=new Blob([JSON.stringify(parsed,null,2)],{type:'application/json;charset=utf-8'});
                const blobUrl=URL.createObjectURL(blob);
                const downloadAnchor=document.createElement('a');
                downloadAnchor.href=blobUrl;
                const dateStr=formatDateLocal(new Date());
                downloadAnchor.download=`loopie_backup_${dateStr}.json`;
                document.body.appendChild(downloadAnchor);downloadAnchor.click();downloadAnchor.remove();
                setTimeout(()=>URL.revokeObjectURL(blobUrl),1000);
            } catch(e) { alert("Backup konnte nicht erstellt werden."); console.error(e); }
        }

        function importLoopieBackup(event) {
            const file=event.target.files[0]; if(!file)return;
            const reader=new FileReader();
            reader.onload=function(e){
                try{
                    const parsed=JSON.parse(e.target.result);
                    if(!parsed||typeof parsed!=='object'||(!Array.isArray(parsed.habits)&&!parsed.settings&&parsed.calories===undefined)) throw new Error('invalid backup');
                    if(Array.isArray(parsed.calorieEntriesMirror)){
                        parsed.calories=parsed.calories&&typeof parsed.calories==='object'?parsed.calories:{};
                        parsed.calories.entries=parsed.calorieEntriesMirror;
                    }
                    if(Array.isArray(parsed.calorieFoodDatabase)){
                        parsed.calories=parsed.calories&&typeof parsed.calories==='object'?parsed.calories:{};
                        parsed.calories.foodDatabase=parsed.calorieFoodDatabase;
                    }
                    if(parsed.calorieSettings){
                        parsed.settings=parsed.settings&&typeof parsed.settings==='object'?parsed.settings:{};
                        parsed.settings.calories=parsed.calorieSettings;
                    }
                    delete parsed.calorieStorageKey;delete parsed.calorieEntriesMirror;delete parsed.calorieFoodDatabase;delete parsed.calorieSettings;
                    if(!confirm('Die vorhandenen Loopie-Daten dieses Browsers werden durch das Backup ersetzt. Auf anderen Geräten gespeicherte Daten bleiben davon unberührt. Backup jetzt einlesen?')) return;
                    localStorage.setItem(loopieStorageKey('coreHabitDataPro'),JSON.stringify(parsed));
                    localStorage.setItem(loopieStorageKey('loopie_calorie_entries'),JSON.stringify(parsed.calories?.entries||[]));
                    alert("Backup erfolgreich wiederhergestellt! Loopie wird jetzt neu geladen...");
                    window.location.reload();
                }catch(error){alert("Fehler beim Lesen der Datei. Bist du sicher, dass es eine Loopie-Backup-JSON-Datei ist?");console.error("Import Fehler:",error);}
                event.target.value="";
            };
            reader.readAsText(file);
        }
