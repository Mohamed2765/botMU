// ═══════════════════════════════════════════════════════════
//   BOT : 𝐌𝐎𝐇𝐀𝐌𝐄𝐃 𝟕𝐀𝐊𝐌
//   Version: 1.0.0
// ═══════════════════════════════════════════════════════════

const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    Browsers,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore
} = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const P = require('pino');
const fs = require('fs');
const readline = require('readline');
const qrcode = require('qrcode-terminal');
const path = require('path');

// ═══════════ شبكة أمان ═══════════
process.on('uncaughtException', err => console.error('خطأ غير متوقع:', err));
process.on('unhandledRejection', err => console.error('رفض غير متوقع:', err));

// ═══════════ الإعدادات ═══════════
const AUTH_FOLDER     = 'auth_info_baileys';
const OWNER_NUMBERS   = ['276712008974397', '201151158382'];
const MAX_RECONNECT   = 5;
const CUSTOM_CMDS_DIR = path.join(__dirname, 'custom_commands');

// ═══════════ الهوية ═══════════
const BOT_NAME = '𝐌𝐎𝐇𝐀𝐌𝐄𝐃 𝟕𝐀𝐊𝐌';
const BOT_SIGN = `★ ${BOT_NAME} ★`;
const H_LINE   = '━'.repeat(32);

// ═══════════ الزخرفة الاحترافية ═══════════
const deco = {
    top: () => `╔${'═'.repeat(30)}╗`,
    bot: () => `╚${'═'.repeat(30)}╝`,
    box: (title) => {
        return `┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓\n` +
               `┃  ${title.padEnd(27)} ┃\n` +
               `┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛`;
    },
    line: (label, value) => `   ▸ ${label.padEnd(16)} ${value}`,
    sign: () => `${H_LINE}\n        ${BOT_SIGN}\n${H_LINE}`,
    full: (title, lines) => {
        const content = lines.map(l => `   ▸ ${l}`).join('\n');
        return `┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓\n` +
               `┃  ${title.padEnd(27)} ┃\n` +
               `┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛\n\n` +
               content +
               `\n\n${H_LINE}\n        ${BOT_SIGN}\n${H_LINE}`;
    },
    short: (text) => `${text}\n\n${H_LINE}\n        ${BOT_SIGN}\n${H_LINE}`
};

// ═══════════ أدوات مساعدة ═══════════
const normalizeNum = n => (n || '').replace(/\D/g, '');
const isOwner = (num, list = OWNER_NUMBERS) => {
    const target = normalizeNum(num);
    if (!target) return false;
    return list.some(o => {
        const owner = normalizeNum(o);
        return owner === target || owner.slice(-9) === target.slice(-9);
    });
};

const sourceTextContent = msg => {
    if (!msg?.message) return '';
    const m = msg.message;
    return m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption ||
           m.videoMessage?.caption || m.buttonsResponseMessage?.selectedButtonId || '';
};

const formatUptime = ms => {
    const s = Math.floor(ms/1000), m = Math.floor(s/60), h = Math.floor(m/60), d = Math.floor(h/24);
    return d > 0 ? `${d} يوم ${h%24} ساعة` :
           h > 0 ? `${h} ساعة ${m%60} دقيقة` :
           m > 0 ? `${m} دقيقة ${s%60} ثانية` : `${s} ثانية`;
};

const clearAuthFolder = f => {
    try {
        if (fs.existsSync(f)) fs.rmSync(f, { recursive: true, force: true });
        fs.mkdirSync(f, { recursive: true });
    } catch {}
};

// ═══════════ نظام الأوامر المضافة ═══════════
const ensureCustomCmdsDir = () => {
    if (!fs.existsSync(CUSTOM_CMDS_DIR)) fs.mkdirSync(CUSTOM_CMDS_DIR, { recursive: true });
};

const isSafeJsFilename = name => /^[^\s\/\\]+\.js$/i.test(name) && !name.includes('..');

const loadCustomCommandFile = filename => {
    const filePath = path.join(CUSTOM_CMDS_DIR, filename);
    const resolved = require.resolve(filePath);
    delete require.cache[resolved];
    const mod = require(filePath);
    const fn = typeof mod === 'function' ? mod : (typeof mod?.default === 'function' ? mod.default : null);
    if (!fn) throw new Error('الملف يجب أن يصدّر دالة عبر module.exports');
    return fn;
};

const loadAllCustomCommands = () => {
    ensureCustomCmdsDir();
    customCommands.clear();
    for (const filename of fs.readdirSync(CUSTOM_CMDS_DIR)) {
        if (!filename.toLowerCase().endsWith('.js')) continue;
        try {
            customCommands.set(filename, loadCustomCommandFile(filename));
            console.log(`✓ تم تحميل: ${filename}`);
        } catch (e) {
            console.error(`✗ فشل تحميل "${filename}":`, e.message);
        }
    }
};

// ═══════════ استخراج الأوامر من الكود ═══════════
const extractCommands = (code) => {
    const commands = new Set();

    const patterns = [
        /text\.trim\(\)\s*!==\s*['"`]([^'"`]+)['"`]/g,
        /text\.startsWith\(['"`]([^'"`]+)['"`]\)/g,
        /text\s*===\s*['"`]([^'"`]+)['"`]/g,
        /cmd\s*===\s*['"`]([^'"`]+)['"`]/g,
        /\[([^\]]+)\]\.includes\(cmd\)/g,
        /\[([^\]]+)\]\.includes\(text\.trim\(\)\)/g
    ];

    for (const pattern of patterns) {
        const matches = [...code.matchAll(pattern)];
        for (const match of matches) {
            if (match[1]) {
                if (match[1].includes("'") || match[1].includes('"') || match[1].includes('`')) {
                    const inner = [...match[1].matchAll(/['"`]([^'"`]+)['"`]/g)];
                    inner.forEach(m => {
                        if (m[1] && (m[1].startsWith('.') || /^[\u0600-\u06FF]/.test(m[1]))) {
                            commands.add(m[1].startsWith('.') ? m[1] : '.' + m[1]);
                        }
                    });
                } else {
                    if (match[1].startsWith('.') || /^[\u0600-\u06FF]/.test(match[1])) {
                        const cmd = match[1].startsWith('.') ? match[1] : '.' + match[1];
                        commands.add(cmd);
                    }
                }
            }
        }
    }

    return [...commands];
};

// ═══════════ الحالة ═══════════
let sock, reconnectCount = 0, pairingCodeRequested = false, stableConnTimer = null;
const customCommands = new Map();
const botStartTime = Date.now();

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const askQuestion = q => new Promise(resolve => rl.question(q, a => resolve(a.trim())));

// ═══════════ الأوامر الأساسية ═══════════
const handlePing = async (jid, s) => {
    const start = Date.now();
    await s.sendMessage(jid, { text: '⟳ جاري القياس...' });
    const ping = Date.now() - start;

    const text = deco.full('قياس الاستجابة', [
        `البنج           ${ping} ms`,
        `مدة التشغيل     ${formatUptime(Date.now() - botStartTime)}`,
        `حالة الاتصال    متصل`,
        `الأوامر النشطة  ${customCommands.size}`
    ]);
    await s.sendMessage(jid, { text });
};

const handleTest = async (jid, s) => {
    const text = deco.full('اختبار النظام', [
        `الحالة          يعمل بنجاح`,
        `الإصدار         1.0.0`,
        `المالك          ${BOT_NAME}`,
        `الأوامر المضافة ${customCommands.size}`,
        `الوقت           ${new Date().toLocaleString('ar-EG')}`
    ]);
    await s.sendMessage(jid, { text });
};

const handleHelp = async (jid, s) => {
    const text = deco.full('قائمة الأوامر', [
        `بنج      ←  قياس سرعة الاستجابة`,
        `تست      ←  التحقق من عمل النظام`,
        `مساعدة   ←  عرض قائمة الأوامر`,
        `اضافه    ←  إضافة أمر جديد`
    ]);
    await s.sendMessage(jid, { text });
};

// ═══════════ دالة إضافة الأوامر بالتنسيق الاحترافي ═══════════
const handleAddCommand = async (msg, jid, text, s) => {
    const match = text.match(/^\.اضافه\s+(\S+)\s*([\s\S]*)$/i);
    const filename = match?.[1];
    let code = match?.[2]?.trim() || '';

    // ═══════════ الزخرفة ═══════════
    const TOP_DECO    = '* ━ ╼╃ ⌬〔﷽〕⌬ ╄╾ ━ *';
    const BOTTOM_DECO = '* ━ ╼╃ ⌬〔 𝐌𝐎𝐇𝐀𝐌𝐄𝐃 𝟕𝐀𝐊𝐌 〕⌬ ╄╾ ━ *';

    // فحص الصيغة
    if (!filename || !isSafeJsFilename(filename)) {
        return s.sendMessage(jid, { text:
            `${TOP_DECO}\n\n` +
            `> *❌ خطأ في الصيغة*\n\n` +
            `> *📌 الصيغة:* \`.اضافه اسم_الملف.js\`\n` +
            `> *💡 أو:* رد على رسالة فيها الكود\n\n` +
            `${BOTTOM_DECO}`
        });
    }

    // جلب الكود من الرسالة المقتبسة إن لم يكن موجوداً
    if (!code) {
        const quoted = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const quotedText = quoted ? sourceTextContent({ message: quoted }) : '';
        if (quotedText) code = quotedText;
    }

    code = code.replace(/^```[a-zA-Z]*\n?/, '').replace(/```$/, '').trim();

    if (!code) {
        return s.sendMessage(jid, { text:
            `${TOP_DECO}\n\n` +
            `> *❌ ملف فارغ*\n\n` +
            `> *📌 السبب:* لم يتم العثور على كود لإضافته\n\n` +
            `${BOTTOM_DECO}`
        });
    }

    if (!/module\.exports/.test(code)) {
        return s.sendMessage(jid, { text:
            `${TOP_DECO}\n\n` +
            `> *❌ كود غير صالح*\n\n` +
            `> *📌 الكود يجب أن يحتوي على:*\n` +
            `> \`module.exports = async (msg, jid, text, s, ctx) => { ... }\`\n\n` +
            `${BOTTOM_DECO}`
        });
    }

    ensureCustomCmdsDir();
    const filePath = path.join(CUSTOM_CMDS_DIR, filename);
    const isUpdate = fs.existsSync(filePath);

    try {
        fs.writeFileSync(filePath, code, 'utf8');
        const fn = loadCustomCommandFile(filename);
        customCommands.set(filename, fn);

        // ═══════════ استخراج الأوامر من الكود ═══════════
        const allCommands = extractCommands(code);
        const mainCmd = allCommands[0] || 'غير معروف';
        const aliases = allCommands.slice(1);

        // ═══════════ بناء الرسالة النهائية ═══════════
        const now = new Date();
        const timestamp = now.toLocaleString('ar-EG', {
            day: 'numeric',
            month: 'numeric',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });

        let msgText = `${TOP_DECO}\n\n`;
        msgText += `> *${isUpdate ? '🔄 تم تحديث أمر' : '✅ تم إضافة أمر جديد'}*\n\n`;
        msgText += `> *📌 الأمر:* \`${mainCmd}\`\n`;

        if (aliases.length > 0) {
            msgText += `> *🔀 الأسماء الأخرى:* ${aliases.map(a => `\`${a}\``).join(' ')}\n`;
        }

        msgText += `> *📂 الملف:* \`${filename}\`\n`;
        msgText += `> *⏰ ${timestamp}*\n\n`;

        const allCmds = [mainCmd, ...aliases];
        msgText += `> *جربه الآن:* ${allCmds.map(c => `\`${c}\``).join(' | ')}\n\n`;
        msgText += `${BOTTOM_DECO}`;

        await s.sendMessage(jid, { text: msgText });

    } catch (e) {
        try { if (!isUpdate && fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch {}
        await s.sendMessage(jid, { text:
            `${TOP_DECO}\n\n` +
            `> *❌ فشل التحميل*\n\n` +
            `> *📌 السبب:* ${e.message}\n\n` +
            `${BOTTOM_DECO}`
        });
    }
};

// ═══════════ معالج الرسائل ═══════════
const setupMessageHandler = (sockInst, ownerList) => {
    sockInst.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify' && type !== 'append') return;

        for (const msg of messages) {
            if (!msg?.key || !msg.message) continue;

            const jid = msg.key.remoteJid;
            const isGroup = jid?.endsWith('@g.us');
            if (jid === 'status@broadcast') continue;

            const sender = isGroup ? (msg.key.participant || '') :
                          (msg.key.fromMe ? sockInst.user.id : jid);
            const senderNum = sender.split('@')[0].split(':')[0];
            const text = sourceTextContent(msg).trim();
            if (!text) continue;

            const cmd = text.split(' ')[0].toLowerCase();
            const isCmd = text.startsWith('.');

            // تشغيل الأوامر المضافة
            for (const [fname, fn] of customCommands) {
                try {
                    await fn(msg, jid, text, sockInst, {
                        isOwner: n => isOwner(n, ownerList),
                        senderNum, sender, isGroup
                    });
                } catch (e) {}
            }

            if (!isCmd) continue;

            try {
                if (cmd === '.بنج' || cmd === '.ping') {
                    await handlePing(jid, sockInst);
                } else if (cmd === '.تست' || cmd === '.test') {
                    await handleTest(jid, sockInst);
                } else if (cmd === '.مساعدة' || cmd === '.help') {
                    await handleHelp(jid, sockInst);
                } else if (cmd === '.اضافه') {
                    if (!isOwner(senderNum, ownerList)) continue;
                    await handleAddCommand(msg, jid, text, sockInst);
                }
            } catch (e) {
                console.error(`خطأ في "${cmd}":`, e);
                await sockInst.sendMessage(jid, { text: deco.short(`خطأ: ${e.message}`) });
            }
        }
    });
};

// ═══════════ بدء البوت ═══════════
const startMainBot = async () => {
    if (!fs.existsSync(AUTH_FOLDER)) fs.mkdirSync(AUTH_FOLDER);
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_FOLDER);
    const { version } = await fetchLatestBaileysVersion();
    console.log(`إصدار WA Web: ${version.join('.')}`);

    let phoneNumber = null, usePairing = false;
    if (!state.creds?.registered) {
        console.log('1. QR Code');
        console.log('2. رمز الاقتران');
        const choice = await askQuestion('اختر 1 أو 2: ');
        if (choice === '2') {
            usePairing = true;
            phoneNumber = await askQuestion('أدخل رقمك: ');
            if (!/^\d{10,15}$/.test(phoneNumber)) { console.log('رقم غير صالح'); process.exit(1); }
        }
    }

    sock = makeWASocket({
        version,
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(state.keys, P({ level: 'silent' }))
        },
        browser: Browsers.ubuntu('Chrome'),
        printQRInTerminal: false,
        logger: P({ level: 'silent' }),
        connectTimeoutMs: 60000,
        keepAliveIntervalMs: 30000,
        syncFullHistory: false,
        markOnlineOnConnect: false,
        msgRetryCounterCache: new Map(),
        getMessage: async () => undefined,
        shouldSyncHistoryMessage: () => false
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async upd => {
        const { connection, lastDisconnect, qr } = upd;

        if (qr && !usePairing) {
            console.log('\nامسح رمز QR:\n');
            qrcode.generate(qr, { small: true });
        }

        if (usePairing && phoneNumber && !state.creds.registered && !pairingCodeRequested) {
            pairingCodeRequested = true;
            try {
                await new Promise(r => setTimeout(r, 5000));
                const code = await sock.requestPairingCode(phoneNumber);
                console.log(`\nرمز الاقتران: ${code?.match(/.{1,4}/g)?.join('-') || code}\n`);
            } catch (e) {
                console.error('فشل طلب الرمز:', e.message);
                usePairing = false;
                pairingCodeRequested = false;
                setTimeout(() => { sock = null; startMainBot(); }, 3000);
                return;
            }
        }

        if (connection === 'open') {
            if (stableConnTimer) clearTimeout(stableConnTimer);
            stableConnTimer = setTimeout(() => { reconnectCount = 0; }, 15000);
            const num = sock.user.id.split(':')[0].split('@')[0];
            console.log(`\n✓ البوت متصل بنجاح`);
            console.log(`  الرقم: ${num}`);
            console.log(`  الأوامر المضافة: ${customCommands.size}\n`);
        }

        if (connection === 'close') {
            if (stableConnTimer) { clearTimeout(stableConnTimer); stableConnTimer = null; }
            const code = lastDisconnect?.error instanceof Boom
                ? lastDisconnect.error.output?.statusCode : undefined;
            console.log(`قطع الاتصال (كود: ${code || '?'})`);

            if (code === DisconnectReason.badSession || code === DisconnectReason.multideviceMismatch) {
                clearAuthFolder(AUTH_FOLDER);
            }

            if (code !== DisconnectReason.loggedOut && reconnectCount < MAX_RECONNECT) {
                reconnectCount++;
                setTimeout(() => { sock = null; startMainBot(); }, 10000 * reconnectCount);
            } else {
                console.log('تم الوصول للحد الأقصى من محاولات الاتصال.');
                rl.close();
                process.exit(1);
            }
        }
    });

    setupMessageHandler(sock, OWNER_NUMBERS);
};

// ═══════════ التشغيل ═══════════
console.log('⟳ جاري تشغيل البوت...\n');
loadAllCustomCommands();
startMainBot().catch(e => {
    console.error('خطأ فادح:', e);
    rl.close();
    process.exit(1);
});
