# BoOprOg Android APK

تطبيق Android عربي خفيف يحتوي على الكتالوج المحلي، إضافة المنتجات بالصور، منع التكرار، اعتماد المنتجات، القص بالإحداثيات مع خطوط إرشادية، حفظ PNG بدون ضغط فاقد، وتصدير PDF.

## البناء من الجهاز

يتطلب حساب Expo/EAS:

```bash
npm install
npx eas-cli login
npx eas-cli build --platform android --profile preview
```

ملف `eas.json` مضبوط لإنتاج APK قابل للتثبيت، وليس AAB.

## البناء من GitHub Actions

المستودع يحتوي على Workflow في `.github/workflows/build-apk.yml`. لربط مشروع Expo بالمستودع وتشغيل البناء تلقائيًا:

1. افتح مشروع Expo من حسابك، ثم اربطه بمستودع GitHub `sesozien/BoOprOg` من إعدادات GitHub/Workflows.

1. من Expo أنشئ Access Token من إعدادات الحساب.

1. في GitHub افتح: **Settings → Secrets and variables → Actions → New repository secret**.

1. سمِّ السر `EXPO_TOKEN` وضع قيمة التوكن فيه. لا تضع التوكن داخل الملفات أو المحادثة.

1. افتح تبويب **Actions** وشغّل Workflow باسم **Build Android APK** من زر **Run workflow**.

1. بعد انتهاء البناء افتح رابط الـ build في Expo، ثم نزّل ملف AtPK على الهاتف.

أي Push إلى `main` يغيّر ملفات التطبيق سيشغّل Workflow تلقائيًا بعد إضافة `EXPO_TOKEN`.

## التثبيت على Android

1. نزّل ملف `.apk` من رابط البناء على الهاتف.

1. اسمح للمتصفح أو مدير الملفات بتثبيت التطبيقات من هذا المصدر عند ظهور التنبيه.

1. اضغط **تثبيت** ثم افتح BoOprOg.

1. لاختبار المشاركة: افتح صورة، اضغط **Share**، اختر BoOprOg، ثم راجع بيانات الصورة واحفظها كمنتج.

البيانات والكتالوج محفوظة محليًا على الهاتف. مسودات الصور المشتركة وبياناتها تحفظ تلقائيًا أثناء الكتابة، وتظل موجودة بعد الخروج من التطبيق حتى تحفظها أو تلغيها يدويًا. استقبال الصور من Share Intent يحتاج APK أو Development Build، ولا يعمل بكامل وظيفته من Expo Go.
