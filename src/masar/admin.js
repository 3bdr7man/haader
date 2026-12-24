  // ---------------- شعب مسار من حاضر، ونقل البيانات السابقة (المسؤول) ----------------
  async function webSecs(box) {
    if (!box || !isAdm()) return; const R = MASAR_WEB.rpc, say = (t, bad) => { const e = $('#wsM', box); if (e) { e.textContent = t; e.style.color = bad ? 'var(--bad)' : ''; } };
    let L; try { L = await R('masar_secs_state'); } catch (e) { box.innerHTML = `<p class="hint-bar">${esc(e.message)}</p>`; return; }
    box.innerHTML = `<div class="accform"><h4>الشعب المفعّلة في مسار</h4><p class="hint-bar">متدربو الشعب المحددة يدخلون مسار بحساباتهم في حاضر. إلغاء شعبة يوقف دخول متدربيها إلى مسار فقط، ولا يحذف نتائجهم.</p>
      <div class="opts">${L.map(x => `<label class="chk"><input type="checkbox" value="${esc(x.id)}" ${x.on ? 'checked' : ''}> <span class="ltr">${esc(x.id)}</span> <small>${x.n} متدربًا${x.course ? ' · ' + esc(x.course) : ''}</small></label>`).join('') || '<span class="hint-bar">لا شعب في حاضر.</span>'}</div>
      <div class="acts" style="justify-content:flex-start"><button class="btn" id="wsGo">حفظ الشعب</button><label class="btn ghost" style="cursor:pointer">نقل بيانات من ملف<input type="file" id="wsF" accept=".json,.jsonl,application/json" hidden></label><span class="hint-bar" id="wsM" role="status"></span></div>
      <p class="hint-bar">«نقل بيانات من ملف» يستعيد نسخة مسار الاحتياطية (النتائج والاختبارات والدرجات والإعدادات). يضيف الناقص فقط، ولا يستبدل شيئًا موجودًا.</p></div>`;
    $('#wsGo', box).onclick = () => { const on = $$('.opts input:checked', box).map(x => x.value), off = L.filter(x => x.on && !on.includes(x.id)); const go = async () => { say('جارٍ الحفظ…'); try { await R('masar_secs_save', { p_secs: on }); const s = await DB.doc('config/roster').get(); ROSTER = { items: cleanRoster(s.data().items), strict: true, src: 'db', at: '' }; toast('✓ حُفظت الشعب وتحدّث الكشف.'); dashboard('settings', 'roster'); } catch (e) { say(e.message, true); } };
      if (off.length) confirmBox('إيقاف شعب', `سيتوقف دخول متدربي ${off.map(x => x.id).join('، ')} إلى مسار. نتائجهم تبقى محفوظة.`, 'إيقاف', go); else go(); };
    $('#wsF', box).onchange = async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return; let D; try { D = webDocs(await f.text()); } catch (er) { return say('الملف ليس نسخة مسار صحيحة.', true); } if (!D.length) return say('لا بيانات في الملف.', true);
      confirmBox('نقل بيانات سابقة', `في الملف ${D.length} سجلًا. يُضاف الناقص منها فقط، ولا يُستبدل ما في المنصة.`, 'انقل', async () => {
        let add = 0, kept = 0, bad = 0, b = [], z = 0; const send = async () => { if (!b.length) return; const r = await R('masar_import', { p_docs: b }); add += r.added; kept += r.kept; bad += r.bad.length; b = []; z = 0; say(`نُقل ${add + kept + bad} من ${D.length}…`); };
        try { for (const d of D) { const n = JSON.stringify(d).length; if (z + n > 600000) await send(); b.push(d); z += n; } await send(); audit('نقل بيانات مسار السابقة', `أُضيف ${add}، وموجود من قبل ${kept}، ومرفوض ${bad}`); say(`اكتمل النقل: أُضيف ${add}، وموجود من قبل ${kept}${bad ? `، ومرفوض ${bad}` : ''}. حدّث الصفحة لقراءتها.`); } catch (er) { say(`توقف النقل: ${er.message} أُضيف ${add}. أعد المحاولة بالملف نفسه، ولن يتكرر شيء.`, true); } });
    };
  }
  // نقل تقدم المتدرب من متصفحه في صفحة مسار السابقة (رمز MSR1 من زر «نسخ تقدمي»)، ويُدمج مع تقدمه هنا
  function webMove(m) {
    const b = $('#mvGo', m); if (!b) return; const say = (t, bad) => { const e = $('#mvM', m); e.textContent = t; e.style.color = bad ? 'var(--bad)' : ''; };
    b.onclick = async () => {
      let d; const c = $('#mvT', m).value.replace(/\s+/g, ''); if (!c) return say('الصق الرمز أولًا.', true);
      try { if (!c.startsWith('MSR1.')) throw 0; const z = Uint8Array.from(atob(c.slice(5)), x => x.charCodeAt(0)); d = JSON.parse(await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream('gzip'))).text()); if (!d || typeof d.labs !== 'object' || !d.student) throw 0; } catch (e) { return say('الرمز غير مكتمل. انسخه كاملًا من صفحة مسار السابقة.', true); }
      if (String(d.student.id) !== S.student.id) return say('هذا الرمز لمتدرب آخر.', true);
      const who = S.student, o = MASAR_WEB.merge(S, d); Object.assign(S, o, { student: who }); act('نقل التقدم', 'من صفحة مسار السابقة'); saveNow(); pushRemote(true); b.disabled = true;
      try { await MASAR_WEB.push(); say('✓ نُقل تقدمك. تُعاد الآن قراءة الصفحة…'); setTimeout(() => location.reload(), 1200); } catch (e) { b.disabled = false; say('حُفظ في هذا المتصفح، وتعذر رفعه الآن: ' + e.message, true); }
    };
  }
  // يقبل نسخة «نسخة احتياطية كاملة» (masar-backup) أو سطورًا كل منها {path, data}
  function webDocs(t) {
    if (/^\s*\{\s*"app"\s*:\s*"masar-backup"/.test(t)) { const b = JSON.parse(t); return [...Object.entries(b.config || {}).map(([k, v]) => ['config/' + k, v]), ...Object.entries(b.data || {}).flatMap(([c, L]) => L.map(([i, v]) => [c + '/' + i, v]))]; }
    return (t.trim().startsWith('[') ? JSON.parse(t) : t.trim().split('\n').map(x => JSON.parse(x))).map(x => Array.isArray(x) ? x : [x.path, x.data]);
  }
