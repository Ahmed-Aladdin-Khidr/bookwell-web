import type { Language } from "../../../core/i18n/messages";
const en = {
  title: "Video consultation",
  loading: "Checking call status…",
  noRequest: "No call has been requested yet.",
  waiting: "Waiting for the clinician to admit the call.",
  admitted: "The call is admitted. Join when you are ready.",
  ended: "This call has ended.",
  mediaStopped: "Your microphone and camera are off.",
  close: "Close call panel",
  expired: "This call expired or access changed.",
  request: "Request this call",
  requestConfirm:
    "Send a call request to your assigned clinician? This does not start your camera or microphone.",
  confirmRequest: "Confirm call request",
  admit: "Admit patient",
  admitConfirm:
    "Admit this patient to the video consultation? Media starts only after each participant chooses Join.",
  confirmAdmission: "Confirm admission",
  cancel: "Go back",
  joinAudio: "Join with audio",
  joinVideo: "Join with camera",
  end: "End call",
  endConfirm:
    "End the call for both participants? Your camera and microphone will stop immediately.",
  confirmEnd: "End for everyone",
  refresh: "Refresh call status",
  consent:
    "Joining starts your microphone. Your camera starts only with Join with camera. Bookwell does not record media. Calls connect directly, so participants may see each other’s network address. Some networks may prevent a connection. Leaving this screen or switching away ends the call.",
  acquiring: "Waiting for camera or microphone permission…",
  connecting: "Connecting to the other participant…",
  connected: "Connected",
  local: "Your preview",
  remote: "Other participant",
  audioOnly: "Audio-only call",
  waitingMedia: "Waiting for the other participant’s media…",
  playAudio: "Play call audio",
  permission:
    "Camera or microphone permission was not granted. Review your browser permissions or choose audio only.",
  device:
    "The selected camera or microphone is unavailable. Check your device and try again.",
  connection: "The connection was lost. End this call before starting another.",
  signal: "The call could not be connected. End this call and try again.",
  access: "Call access could not be confirmed. Media has stopped.",
  timeout: "The other participant did not connect in time. Media has stopped.",
  unavailable:
    "Call status is temporarily unavailable. Refresh before joining.",
  denied:
    "Your call access has changed. Sign in again or check with the clinic.",
  actionFailed:
    "That action could not be confirmed. Refresh the call status before trying again.",
  mute: "Mute microphone",
  unmute: "Unmute microphone",
  pauseCamera: "Pause camera",
  resumeCamera: "Resume camera",
  direct: "Direct connection · No recording",
  requestHint:
    "Requests are available shortly before the scheduled appointment. The server confirms availability.",
};
const ar: typeof en = {
  title: "استشارة بالفيديو",
  loading: "جارٍ التحقق من حالة المكالمة…",
  noRequest: "لم يُطلب إجراء مكالمة بعد.",
  waiting: "في انتظار سماح الممارس ببدء المكالمة.",
  admitted: "تم السماح بالمكالمة. انضم عندما تكون جاهزًا.",
  ended: "انتهت هذه المكالمة.",
  mediaStopped: "توقفت الكاميرا والميكروفون.",
  close: "إغلاق لوحة المكالمة",
  expired: "انتهت مهلة المكالمة أو تغيّرت الصلاحيات.",
  request: "طلب هذه المكالمة",
  requestConfirm:
    "هل تريد إرسال طلب مكالمة إلى الممارس المسؤول؟ لا يؤدي ذلك إلى تشغيل الكاميرا أو الميكروفون.",
  confirmRequest: "تأكيد طلب المكالمة",
  admit: "السماح للمريض بالدخول",
  admitConfirm:
    "هل تسمح لهذا المريض بالدخول إلى الاستشارة؟ لا تبدأ الوسائط إلا بعد أن يختار كل طرف الانضمام.",
  confirmAdmission: "تأكيد السماح",
  cancel: "رجوع",
  joinAudio: "الانضمام بالصوت",
  joinVideo: "الانضمام بالكاميرا",
  end: "إنهاء المكالمة",
  endConfirm:
    "هل تريد إنهاء المكالمة للطرفين؟ ستتوقف الكاميرا والميكروفون فورًا.",
  confirmEnd: "إنهاء للجميع",
  refresh: "تحديث حالة المكالمة",
  consent:
    "يؤدي الانضمام إلى تشغيل الميكروفون. لا تعمل الكاميرا إلا عند اختيار الانضمام بالكاميرا. لا يسجل Bookwell الوسائط. الاتصال مباشر، لذلك قد يرى كل طرف عنوان شبكة الطرف الآخر. قد تمنع بعض الشبكات الاتصال. تؤدي مغادرة هذه الشاشة أو الانتقال بعيدًا عنها إلى إنهاء المكالمة.",
  acquiring: "في انتظار إذن الكاميرا أو الميكروفون…",
  connecting: "جارٍ الاتصال بالطرف الآخر…",
  connected: "متصل",
  local: "معاينتك",
  remote: "الطرف الآخر",
  audioOnly: "مكالمة صوتية فقط",
  waitingMedia: "في انتظار وسائط الطرف الآخر…",
  playAudio: "تشغيل صوت المكالمة",
  permission:
    "لم يُمنح إذن الكاميرا أو الميكروفون. راجع أذونات المتصفح أو اختر الصوت فقط.",
  device: "الكاميرا أو الميكروفون المحدد غير متاح. تحقق من الجهاز وحاول مجددًا.",
  connection: "انقطع الاتصال. أنهِ هذه المكالمة قبل بدء أخرى.",
  signal: "تعذر توصيل المكالمة. أنهِ هذه المكالمة وحاول مجددًا.",
  access: "تعذر تأكيد صلاحية المكالمة. توقفت الوسائط.",
  timeout: "لم يتصل الطرف الآخر في الوقت المحدد. توقفت الوسائط.",
  unavailable: "حالة المكالمة غير متاحة مؤقتًا. حدّث الحالة قبل الانضمام.",
  denied: "تغيّرت صلاحية المكالمة. سجّل الدخول مجددًا أو راجع العيادة.",
  actionFailed: "تعذر تأكيد هذا الإجراء. حدّث حالة المكالمة قبل المحاولة مجددًا.",
  mute: "كتم الميكروفون",
  unmute: "إلغاء كتم الميكروفون",
  pauseCamera: "إيقاف الصورة مؤقتًا",
  resumeCamera: "استئناف الصورة",
  direct: "اتصال مباشر · دون تسجيل",
  requestHint:
    "تتاح الطلبات قبل الموعد المحدد بقليل. يؤكد الخادم توفر المكالمة.",
};
export const videoCopy: Record<Language, typeof en> = { en, ar };
