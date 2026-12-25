import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import * as FileSystem from 'expo-file-system/legacy';
import { Asset } from 'expo-asset';
import { useIncomingShare } from 'expo-sharing';
import JSZip from 'jszip';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  PanResponder,
  Pressable,
  SafeAreaView,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

type Product = {
  id: string;
  name: string;
  price: string;
  costPrice?: string;
  notes: string;
  imageUri: string;
  approved: boolean;
  category?: string;
  packCount?: string;
  cartonCount?: string;
  piecePrice?: string;
};

type IncomingDraft = {
  id: string;
  imageUri: string;
  name: string;
  price: string;
  costPrice: string;
  category: string;
  packCount: string;
  cartonCount: string;
  notes: string;
};

type CropBox = { x: number; y: number; width: number; height: number };

type InvoiceRecord = {
  id: string;
  createdAt: string;
  customerName: string;
  totalAmount: number;
  totalPieces: number;
  items: { productId: string; name: string; quantity: number; price: number; costPrice: number }[];
};

type WatermarkPosition = 'center' | 'bottomRight' | 'bottomLeft' | 'topRight';

const CATALOG_KEY = 'bo0_mobile_catalog_v1';
const INCOMING_DRAFTS_KEY = 'bo0_mobile_incoming_drafts_v1';
const INVOICE_HISTORY_KEY = 'bo0_mobile_invoice_history_v1';
const RED = '#e3484d';
const BG = '#101217';
const PANEL = '#191c24';
const MUTED = '#9ea4b4';

export default function App() {
  const [tab, setTab] = useState<'catalog' | 'invoice' | 'purchase' | 'reports' | 'crop' | 'watermark' | 'settings'>('catalog');
  const [products, setProducts] = useState<Product[]>([]);
  const [draftName, setDraftName] = useState('');
  const [draftPrice, setDraftPrice] = useState('');
  const [draftCostPrice, setDraftCostPrice] = useState('');
  const [draftCategory, setDraftCategory] = useState('أخرى');
  const [draftPackCount, setDraftPackCount] = useState('1');
  const [draftCartonCount, setDraftCartonCount] = useState('1');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftImage, setDraftImage] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('الكل');
  const [minPriceFilter, setMinPriceFilter] = useState('');
  const [maxPriceFilter, setMaxPriceFilter] = useState('');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkPrice, setBulkPrice] = useState('');
  const [bulkCostPrice, setBulkCostPrice] = useState('');
  const [bulkNameAppend, setBulkNameAppend] = useState('');
  const [bulkCategoryAppend, setBulkCategoryAppend] = useState('');
  const [bulkPackCount, setBulkPackCount] = useState('');
  const [bulkCartonCount, setBulkCartonCount] = useState('');
  const [bulkNotesAppend, setBulkNotesAppend] = useState('');
  const [cropImage, setCropImage] = useState('');
  const [cropBox, setCropBox] = useState<CropBox>({ x: 0, y: 0, width: 1000, height: 1000 });
  const [sourceSize, setSourceSize] = useState({ width: 1000, height: 1000 });
  const [bulkCropQueue, setBulkCropQueue] = useState<string[]>([]);
  const [bulkCropIndex, setBulkCropIndex] = useState(0);
  const [watermarkText, setWatermarkText] = useState('Bo0 Factory');
  const [watermarkPosition, setWatermarkPosition] = useState<WatermarkPosition>('bottomRight');
  const [watermarkOpacity, setWatermarkOpacity] = useState(0.55);
  const [watermarkQueue, setWatermarkQueue] = useState<string[]>([]);
  const [watermarkIndex, setWatermarkIndex] = useState(0);
  const watermarkCanvasRef = useRef<any>(null);
  const [busy, setBusy] = useState(false);
  const [incomingDrafts, setIncomingDrafts] = useState<IncomingDraft[]>([]);
  const [incomingDraftsHydrated, setIncomingDraftsHydrated] = useState(false);
  const [shareSignature, setShareSignature] = useState('');
  const [invoiceCustomerName, setInvoiceCustomerName] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toLocaleDateString('ar-EG'));
  const [invoiceAddress, setInvoiceAddress] = useState('');
  const [invoicePhone, setInvoicePhone] = useState('');
  const [invoiceSelectedIds, setInvoiceSelectedIds] = useState<string[]>([]);
  const [invoiceQuantities, setInvoiceQuantities] = useState<Record<string, string>>({});
  const [invoiceHistory, setInvoiceHistory] = useState<InvoiceRecord[]>([]);
  const invoicePreviewRef = useRef<any>(null);
  const { resolvedSharedPayloads, clearSharedPayloads } = useIncomingShare();

  const categories = useMemo(
    () => ['الكل', ...Array.from(new Set(products.map((item) => item.category || 'أخرى')))],
    [products]
  );

  const visibleProducts = useMemo(
    () =>
      products.filter((item) => {
        const needle = searchQuery.trim().toLowerCase();
        const matchesSearch =
          !needle || `${item.name} ${item.category || ''} ${item.notes}`.toLowerCase().includes(needle);
        const matchesCategory = categoryFilter === 'الكل' || (item.category || 'أخرى') === categoryFilter;
        const price = Number(item.price.replace(',', '.')) || 0;
        const min = Number(minPriceFilter.replace(',', '.')) || 0;
        const max = Number(maxPriceFilter.replace(',', '.')) || 0;
        return (
          matchesSearch &&
          matchesCategory &&
          (!minPriceFilter || price >= min) &&
          (!maxPriceFilter || price <= max)
        );
      }),
    [products, searchQuery, categoryFilter, minPriceFilter, maxPriceFilter]
  );

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(CATALOG_KEY),
      AsyncStorage.getItem(INCOMING_DRAFTS_KEY),
      AsyncStorage.getItem(INVOICE_HISTORY_KEY),
    ])
      .then(([catalogValue, draftsValue, historyValue]) => {
        if (catalogValue)
          setProducts(
            JSON.parse(catalogValue).map((item: Product) => ({
              ...item,
              costPrice: item.costPrice || '',
              cartonCount: item.cartonCount || '1',
              piecePrice:
                item.piecePrice ||
                (Number(item.price) && Number(item.packCount)
                  ? (Number(item.price) / Number(item.packCount)).toFixed(2)
                  : ''),
            }))
          );
        if (draftsValue)
          setIncomingDrafts(
            JSON.parse(draftsValue).map((draft: IncomingDraft) => ({
              ...draft,
              costPrice: draft.costPrice || '',
              cartonCount: draft.cartonCount || '1',
            }))
          );
        if (historyValue) setInvoiceHistory(JSON.parse(historyValue));
      })
      .catch(() => Alert.alert('تعذر استعادة البيانات', 'سيستمر التطبيق ويمكنك إدخال البيانات من جديد.'))
      .finally(() => setIncomingDraftsHydrated(true));
  }, []);

  useEffect(() => {
    if (!incomingDraftsHydrated) return;
    AsyncStorage.setItem(INCOMING_DRAFTS_KEY, JSON.stringify(incomingDrafts)).catch(() => undefined);
  }, [incomingDrafts, incomingDraftsHydrated]);

  useEffect(() => {
    if (!incomingDraftsHydrated) return;
    const sharedImages = resolvedSharedPayloads.filter(
      (payload) => payload.contentType === 'image' && payload.contentUri
    );
    const signature = sharedImages.map((payload) => payload.contentUri).join('|');
    if (!sharedImages.length || signature === shareSignature) return;
    setShareSignature(signature);
    setBusy(true);
    Promise.all(
      sharedImages.map(async (payload, index) => {
        const source = payload.contentUri as string;
        const extension = payload.originalName?.split('.').pop() || 'jpg';
        const target = `${FileSystem.documentDirectory}shared_${Date.now()}_${index}.${extension}`;
        await FileSystem.copyAsync({ from: source, to: target });
        return {
          id: `${Date.now()}_${index}`,
          imageUri: target,
          name: payload.originalName?.replace(/\.[^/.]+$/, '') || '',
          price: '',
          costPrice: '',
          category: 'أخرى',
          packCount: '1',
          cartonCount: '1',
          notes: '',
        };
      })
    )
      .then((drafts) => {
        setIncomingDrafts((current) => [...current, ...drafts]);
        setTab('catalog');
      })
      .catch(() => Alert.alert('تعذر استقبال الصور', 'جرّب المشاركة مرة أخرى من المعرض أو واتساب.'))
      .finally(() => setBusy(false));
  }, [resolvedSharedPayloads, shareSignature, incomingDraftsHydrated]);

  const persist = async (next: Product[]) => {
    setProducts(next);
    await AsyncStorage.setItem(CATALOG_KEY, JSON.stringify(next));
  };

  const chooseImage = async (forCrop = false) => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    if (forCrop) {
      setBulkCropQueue([]);
      setBulkCropIndex(0);
      setCropImage(asset.uri);
      setSourceSize({ width: asset.width || 1000, height: asset.height || 1000 });
      setCropBox({ x: 0, y: 0, width: asset.width || 1000, height: asset.height || 1000 });
      setTab('crop');
    } else {
      setDraftImage(asset.uri);
    }
  };

  const saveProduct = async () => {
    if (!draftName.trim() || !draftImage) {
      Alert.alert('بيانات ناقصة', 'اكتب اسم المنتج واختر صورته أولًا.');
      return;
    }
    if (
      products.some(
        (item) => item.id !== editingId && item.name.trim().toLowerCase() === draftName.trim().toLowerCase()
      )
    ) {
      Alert.alert('المنتج موجود', 'يوجد منتج بنفس الاسم في الكتالوج.');
      return;
    }
    const packCount = draftPackCount.trim() || '1';
    const price = draftPrice.trim();
    const piecePrice =
      Number(price.replace(',', '.')) && Number(packCount.replace(',', '.'))
        ? (Number(price.replace(',', '.')) / Number(packCount.replace(',', '.'))).toFixed(2)
        : '';
    const product: Product = {
      id: editingId || Date.now().toString(),
      name: draftName.trim(),
      price,
      costPrice: draftCostPrice.trim(),
      category: draftCategory.trim() || 'أخرى',
      packCount,
      cartonCount: draftCartonCount.trim() || '1',
      piecePrice,
      notes: draftNotes.trim(),
      imageUri: draftImage,
      approved: editingId ? products.find((item) => item.id === editingId)?.approved || false : false,
    };
    const next = editingId ? products.map((item) => (item.id === editingId ? product : item)) : [product, ...products];
    await persist(next);
    setEditingId(null);
    setDraftName('');
    setDraftPrice('');
    setDraftCostPrice('');
    setDraftCategory('أخرى');
    setDraftPackCount('1');
    setDraftCartonCount('1');
    setDraftNotes('');
    setDraftImage('');
    Alert.alert('تم الحفظ', editingId ? 'تم تحديث بيانات المنتج.' : 'أضيف المنتج إلى الكتالوج المحلي.');
  };

  const editProduct = (item: Product) => {
    setEditingId(item.id);
    setDraftName(item.name);
    setDraftPrice(item.price);
    setDraftCostPrice(item.costPrice || '');
    setDraftCategory(item.category || 'أخرى');
    setDraftPackCount(item.packCount || '1');
    setDraftCartonCount(item.cartonCount || '1');
    setDraftNotes(item.notes);
    setDraftImage(item.imageUri);
    setTab('catalog');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraftName('');
    setDraftPrice('');
    setDraftCostPrice('');
    setDraftCategory('أخرى');
    setDraftPackCount('1');
    setDraftCartonCount('1');
    setDraftNotes('');
    setDraftImage('');
  };

  const toggleSelected = (id: string) =>
    setSelectedProductIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );

  const toggleSelectAll = () => {
    if (selectedProductIds.length === visibleProducts.length && visibleProducts.length > 0) {
      setSelectedProductIds([]);
    } else {
      setSelectedProductIds(visibleProducts.map((item) => item.id));
    }
  };

  const loadCropTarget = (productId: string) => {
    const item = products.find((p) => p.id === productId);
    if (!item?.imageUri) return;
    setCropImage(item.imageUri);
    Image.getSize(
      item.imageUri,
      (width, height) => {
        setSourceSize({ width, height });
        setCropBox({ x: 0, y: 0, width, height });
      },
      () => {
        setSourceSize({ width: 1000, height: 1000 });
        setCropBox({ x: 0, y: 0, width: 1000, height: 1000 });
      }
    );
  };

  const startBulkCrop = () => {
    if (!selectedProductIds.length) return;
    const queue = selectedProductIds.filter((id) => products.some((p) => p.id === id && p.imageUri));
    if (!queue.length) return;
    setBulkCropQueue(queue);
    setBulkCropIndex(0);
    loadCropTarget(queue[0]);
    setTab('crop');
  };

  const startWatermark = () => {
    if (!selectedProductIds.length) return;
    const queue = selectedProductIds.filter((id) => products.some((p) => p.id === id && p.imageUri));
    if (!queue.length) return;
    setWatermarkQueue(queue);
    setWatermarkIndex(0);
    setTab('watermark');
  };

  const applyBulkEdit = async () => {
    if (!selectedProductIds.length) return;
    if (
      !bulkPrice.trim() &&
      !bulkCostPrice.trim() &&
      !bulkNameAppend.trim() &&
      !bulkCategoryAppend.trim() &&
      !bulkPackCount.trim() &&
      !bulkCartonCount.trim() &&
      !bulkNotesAppend.trim()
    ) {
      Alert.alert('مفيش تعديل', 'اكتب قيمة واحدة على الأقل لتطبيقها على المنتجات المحددة.');
      return;
    }
    const next = products.map((item) => {
      if (!selectedProductIds.includes(item.id)) return item;
      const price = bulkPrice.trim() || item.price;
      const costPrice = bulkCostPrice.trim() || item.costPrice || '';
      const packCount = bulkPackCount.trim() || item.packCount || '1';
      const name = bulkNameAppend.trim() ? `${item.name} ${bulkNameAppend.trim()}` : item.name;
      const category = bulkCategoryAppend.trim()
        ? `${item.category || 'أخرى'} • ${bulkCategoryAppend.trim()}`
        : item.category || 'أخرى';
      const notes = bulkNotesAppend.trim()
        ? [item.notes.trim(), bulkNotesAppend.trim()].filter(Boolean).join(' • ')
        : item.notes;
      const piecePrice =
        Number(price.replace(',', '.')) && Number(packCount.replace(',', '.'))
          ? (Number(price.replace(',', '.')) / Number(packCount.replace(',', '.'))).toFixed(2)
          : item.piecePrice || '';
      return {
        ...item,
        name,
        price,
        costPrice,
        category,
        packCount,
        cartonCount: bulkCartonCount.trim() || item.cartonCount || '1',
        notes,
        piecePrice,
      };
    });
    await persist(next);
    setSelectedProductIds([]);
    setBulkEditOpen(false);
    setBulkPrice('');
    setBulkCostPrice('');
    setBulkNameAppend('');
    setBulkCategoryAppend('');
    setBulkPackCount('');
    setBulkCartonCount('');
    setBulkNotesAppend('');
    Alert.alert('تم التعديل الجماعي', `اتحدث ${selectedProductIds.length} منتج مع الحفاظ على البيانات الأصلية.`);
  };

  const bulkApprove = async () => {
    if (!selectedProductIds.length) return;
    await persist(
      products.map((item) => (selectedProductIds.includes(item.id) ? { ...item, approved: true } : item))
    );
    setSelectedProductIds([]);
  };

  const bulkDelete = () => {
    if (!selectedProductIds.length) return;
    Alert.alert('حذف المنتجات المحددة', `سيتم حذف ${selectedProductIds.length} منتجات.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: async () => {
          await persist(products.filter((item) => !selectedProductIds.includes(item.id)));
          setSelectedProductIds([]);
        },
      },
    ]);
  };

  const shareProduct = async (item: Product) => {
    await Share.share({
      message: `${item.name}\nالسعر: ${item.price || 'عند الطلب'} جنيه\nسعر القطعة: ${
        item.piecePrice || 'غير محسوب'
      } جنيه\nالعبوة: ${item.packCount || '1'} • الكراتين: ${item.cartonCount || '1'}\nالتصنيف: ${
        item.category || 'أخرى'
      }\n${item.notes || ''}\n\nBo0 Factory`,
    });
  };

  const updateIncomingDraft = (
    id: string,
    field: keyof Omit<IncomingDraft, 'id' | 'imageUri'>,
    value: string
  ) => {
    setIncomingDrafts((current) =>
      current.map((draft) => (draft.id === id ? { ...draft, [field]: value } : draft))
    );
  };

  const saveIncomingDrafts = async () => {
    const valid = incomingDrafts.filter((draft) => draft.name.trim());
    if (!valid.length) {
      Alert.alert('بيانات ناقصة', 'اكتب اسم منتج واحد على الأقل قبل الحفظ.');
      return;
    }
    const names = new Set(products.map((item) => item.name.trim().toLowerCase()));
    const additions = valid
      .filter((draft) => !names.has(draft.name.trim().toLowerCase()))
      .map((draft) => ({
        id: `${Date.now()}_${draft.id}`,
        name: draft.name.trim(),
        price: draft.price.trim(),
        costPrice: (draft.costPrice || '').trim(),
        category: draft.category.trim() || 'أخرى',
        packCount: draft.packCount.trim() || '1',
        cartonCount: (draft.cartonCount || '1').trim() || '1',
        piecePrice:
          Number(draft.price.replace(',', '.')) && Number(draft.packCount.replace(',', '.'))
            ? (Number(draft.price.replace(',', '.')) / Number(draft.packCount.replace(',', '.'))).toFixed(2)
            : '',
        notes: draft.notes.trim(),
        imageUri: draft.imageUri,
        approved: false,
      }));
    await persist([...additions, ...products]);
    const skipped = valid.length - additions.length;
    const incomplete = incomingDrafts.filter((draft) => !draft.name.trim());
    setIncomingDrafts(incomplete);
    clearSharedPayloads();
    await AsyncStorage.setItem(INCOMING_DRAFTS_KEY, JSON.stringify(incomplete));
    Alert.alert(
      'تم الحفظ',
      `تمت إضافة ${additions.length} صور${skipped ? ` وتخطي ${skipped} مكرر` : ''}${
        incomplete.length ? ` وبقاء ${incomplete.length} مسودة ناقصة` : ''
      } إلى الكتالوج.`
    );
  };

  const applyCrop = async () => {
    if (!cropImage) return;
    setBusy(true);
    try {
      const result = await ImageManipulator.manipulateAsync(
        cropImage,
        [{ crop: { originX: cropBox.x, originY: cropBox.y, width: cropBox.width, height: cropBox.height } }],
        { compress: 1, format: ImageManipulator.SaveFormat.PNG }
      );
      if (bulkCropQueue.length > 0) {
        const currentId = bulkCropQueue[bulkCropIndex];
        const nextProducts = products.map((p) => (p.id === currentId ? { ...p, imageUri: result.uri } : p));
        await persist(nextProducts);
        if (bulkCropIndex + 1 < bulkCropQueue.length) {
          const nextIdx = bulkCropIndex + 1;
          setBulkCropIndex(nextIdx);
          loadCropTarget(bulkCropQueue[nextIdx]);
          Alert.alert('تم قص صورة', `تم تحديث الصورة ${nextIdx} من ${bulkCropQueue.length}، استمر في التالية.`);
        } else {
          setBulkCropQueue([]);
          setBulkCropIndex(0);
          setSelectedProductIds([]);
          setTab('catalog');
          Alert.alert('تم القص الجماعي', 'تم تحديث صور كل المنتجات المحددة بصيغة PNG.');
        }
      } else {
        setDraftImage(result.uri);
        setCropImage(result.uri);
        setSourceSize({ width: result.width, height: result.height });
        setCropBox({ x: 0, y: 0, width: result.width, height: result.height });
        setTab('catalog');
        Alert.alert('تم القص', 'تم حفظ الصورة بصيغة PNG بدون ضغط فاقد للجودة. يمكنك الآن إدخال بيانات المنتج.');
      }
    } catch {
      Alert.alert('تعذر القص', 'جرّب صورة أخرى أو صغّر حدود القص.');
    } finally {
      setBusy(false);
    }
  };

  const applyWatermarkAction = async (saveToProduct: boolean, shouldShare: boolean) => {
    const activeId = watermarkQueue[watermarkIndex] || selectedProductIds[0];
    const targetProduct = products.find((p) => p.id === activeId);
    if (!targetProduct || !watermarkCanvasRef.current) return;
    setBusy(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 180));
      const capturedUri = await captureRef(watermarkCanvasRef.current, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });
      const destUri = `${FileSystem.documentDirectory}wm_${targetProduct.id}_${Date.now()}.png`;
      await FileSystem.copyAsync({ from: capturedUri, to: destUri });

      if (saveToProduct) {
        const nextProducts = products.map((p) => (p.id === targetProduct.id ? { ...p, imageUri: destUri } : p));
        await persist(nextProducts);
      }
      if (shouldShare) {
        await shareFile(destUri, 'image/png', 'مشاركة صورة بالعلامة المائية', 'png');
      }

      if (watermarkQueue.length > 0 && watermarkIndex + 1 < watermarkQueue.length) {
        setWatermarkIndex((prev) => prev + 1);
        Alert.alert('تمت العلامة المائية', `تمت معالجة الصورة ${watermarkIndex + 1} من ${watermarkQueue.length}.`);
      } else {
        setWatermarkQueue([]);
        setWatermarkIndex(0);
        setSelectedProductIds([]);
        Alert.alert('تم الانتهاء', saveToProduct ? 'تم حفظ العلامة المائية على المنتجات.' : 'تم تجهيز الصورة.');
      }
    } catch {
      Alert.alert('تعذر إضافة العلامة المائية', 'جرّب مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const adjustCrop = (field: keyof CropBox, amount: number) => {
    setCropBox((current) => {
      const next = { ...current, [field]: Math.round(current[field] + amount) };
      next.x = Math.max(0, Math.min(next.x, sourceSize.width - 1));
      next.y = Math.max(0, Math.min(next.y, sourceSize.height - 1));
      next.width = Math.max(1, Math.min(next.width, sourceSize.width - next.x));
      next.height = Math.max(1, Math.min(next.height, sourceSize.height - next.y));
      return next;
    });
  };

  const shareFile = async (uri: string, mimeType: string, dialogTitle: string, extension: string) => {
    if (!(await Sharing.isAvailableAsync())) {
      Alert.alert('المشاركة غير متاحة', 'جرّب فتح التطبيق على هاتف Android فعلي وتأكد من وجود تطبيق مشاركة مثبت.');
      return;
    }
    const shareUri = `${FileSystem.cacheDirectory}booprog_share_${Date.now()}.${extension}`;
    try {
      await FileSystem.copyAsync({ from: uri, to: shareUri });
      await Sharing.shareAsync(shareUri, { mimeType, dialogTitle, UTI: mimeType });
    } catch {
      try {
        await Sharing.shareAsync(uri, { mimeType, dialogTitle, UTI: mimeType });
      } catch {
        Alert.alert('تعذر مشاركة الملف', 'تم إنشاء الملف لكن Android لم يفتح نافذة المشاركة. جرّب مرة أخرى.');
      }
    }
  };

  const makePdfImage = async (uri: string) => {
    let resizedUri = '';
    try {
      const resized = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 900 } }], {
        compress: 0.78,
        format: ImageManipulator.SaveFormat.JPEG,
      });
      resizedUri = resized.uri;
      const base64 = await FileSystem.readAsStringAsync(resizedUri, { encoding: FileSystem.EncodingType.Base64 });
      return `<img src="data:image/jpeg;base64,${base64}" />`;
    } catch {
      return '';
    } finally {
      if (resizedUri && resizedUri !== uri)
        FileSystem.deleteAsync(resizedUri, { idempotent: true }).catch(() => undefined);
    }
  };

  const exportPdf = async (approvedOnly = false, tableMode = false, selectedIds?: string[]) => {
    const list = selectedIds
      ? products.filter((item) => selectedIds.includes(item.id))
      : approvedOnly
      ? products.filter((item) => item.approved)
      : products;
    if (!list.length) {
      Alert.alert('الكتالوج فارغ', 'أضف منتجًا واحدًا على الأقل.');
      return;
    }
    setBusy(true);
    try {
      const cards: string[] = [];
      for (const item of list) {
        const image = tableMode ? '' : await makePdfImage(item.imageUri);
        cards.push(
          tableMode
            ? `<tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.category || 'أخرى')}</td><td>${escapeHtml(
                item.price || 'عند الطلب'
              )}</td><td>${escapeHtml(item.piecePrice || '')}</td><td>${escapeHtml(
                item.packCount || '1'
              )}</td><td>${escapeHtml(item.cartonCount || '1')}</td><td>${escapeHtml(item.notes)}</td></tr>`
            : `<article><div class="photo">${image}</div><h2>${escapeHtml(item.name)}</h2><strong>${escapeHtml(
                item.price || 'السعر عند الطلب'
              )} جنيه</strong><p>${escapeHtml(item.category || 'أخرى')} • ${escapeHtml(
                item.packCount || '1'
              )} عبوة • ${escapeHtml(item.cartonCount || '1')} كرتونة</p><p>سعر القطعة: ${escapeHtml(
                item.piecePrice || 'غير محسوب'
              )} جنيه</p><p>${escapeHtml(item.notes)}</p></article>`
        );
      }
      const content = tableMode
        ? `<table><thead><tr><th>اسم المنتج</th><th>التصنيف</th><th>السعر</th><th>سعر القطعة</th><th>عدد العبوة</th><th>عدد الكراتين</th><th>الملاحظات</th></tr></thead><tbody>${cards.join(
            ''
          )}</tbody></table>`
        : `<main>${cards.join('')}</main>`;
      const html = `<html dir="rtl"><head><meta charset="utf-8"><style>body{font-family:Arial;background:#fff;color:#171923;padding:20px}h1{color:#d94248;border-bottom:3px solid #d94248;padding-bottom:10px}main{display:flex;flex-wrap:wrap;gap:12px}article{width:46%;border:1px solid #ddd;border-radius:12px;padding:10px;margin-bottom:12px;box-sizing:border-box}.photo{height:170px;text-align:center}.photo img{max-width:100%;max-height:170px}h2{font-size:18px;margin:8px 0}strong{color:#d94248;font-size:17px}p{color:#555}table{width:100%;border-collapse:collapse;margin-top:18px}th{background:#e3484d;color:#fff}td,th{border:1px solid #cfd3dc;padding:10px;text-align:right}tr:nth-child(even){background:#f5f6f8}</style></head><body><h1>${
        tableMode ? 'جدول كتالوج المنتجات' : 'كتالوج المنتجات'
      }</h1>${content}</body></html>`;
      const file = await Print.printToFileAsync({ html });
      await shareFile(file.uri, 'application/pdf', 'مشاركة كتالوج المنتجات', 'pdf');
    } catch {
      Alert.alert('تعذر إنشاء PDF', 'تأكد من وجود منتجات وصور محفوظة.');
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    if (!products.length) {
      Alert.alert('الكتالوج فارغ', 'أضف منتجًا واحدًا على الأقل.');
      return;
    }
    const rows = [
      ['اسم المنتج', 'التصنيف', 'السعر', 'سعر التكلفة', 'سعر القطعة', 'عدد العبوة', 'عدد الكراتين', 'الملاحظات', 'معتمد'],
      ...products.map((item) => [
        item.name,
        item.category || 'أخرى',
        item.price,
        item.costPrice || '',
        item.piecePrice || '',
        item.packCount || '1',
        item.cartonCount || '1',
        item.notes,
        item.approved ? 'نعم' : 'لا',
      ]),
    ];
    const csv =
      '\uFEFF' + rows.map((row) => row.map((value) => `"${String(value || '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const uri = `${FileSystem.documentDirectory}booprog_catalog_${Date.now()}.csv`;
    await FileSystem.writeAsStringAsync(uri, csv, { encoding: FileSystem.EncodingType.UTF8 });
    await shareFile(uri, 'text/csv', 'مشاركة جدول الكتالوج', 'csv');
  };

  const exportTemplateXlsx = async () => {
    if (!products.length) {
      Alert.alert('الكتالوج فارغ', 'أضف منتجًا واحدًا على الأقل.');
      return;
    }
    setBusy(true);
    try {
      const asset = Asset.fromModule(require('./assets/catalog-template.xlsx'));
      await asset.downloadAsync();
      const templateUri = asset.localUri || asset.uri;
      const templateBase64 = await FileSystem.readAsStringAsync(templateUri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const zip = await JSZip.loadAsync(templateBase64, { base64: true });
      const sheetPath = 'xl/worksheets/sheet2.xml';
      let sheetXml = await zip.file(sheetPath)?.async('string');
      if (!sheetXml) throw new Error('catalog-sheet-not-found');
      const escapeXml = (value: string) =>
        value
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&apos;');
      const setCell = (ref: string, value: string | number) => {
        const cellPattern = new RegExp(`(<c\\b[^>]*\\br="${ref}"[^>]*>)[\\s\\S]*?(</c>)`);
        const match = sheetXml!.match(cellPattern);
        if (!match) return;
        const openTag = match[1].replace(/\s+t="[^"]*"/g, '').replace(/>$/, '');
        const content = typeof value === 'number' ? `<v>${value}</v>` : `<is><t>${escapeXml(value)}</t></is>`;
        const type = typeof value === 'number' ? 'n' : 'inlineStr';
        sheetXml = sheetXml!.replace(cellPattern, `${openTag} t="${type}">${content}${match[2]}`);
      };
      for (let row = 7; row <= 100; row += 1) {
        const product = products[row - 7];
        setCell(`A${row}`, 'لا');
        setCell(`B${row}`, row - 6);
        setCell(`C${row}`, '');
        setCell(`D${row}`, product?.name || '');
        setCell(`E${row}`, product ? Number(product.packCount) || 1 : '');
        setCell(`F${row}`, product ? Number(product.cartonCount) || 1 : '');
        setCell(`G${row}`, product ? Number(product.price.replace(',', '.')) || 0 : '');
        setCell(`H${row}`, product ? Number(product.price.replace(',', '.')) || 0 : '');
      }
      zip.file(sheetPath, sheetXml);
      const outputBase64 = await zip.generateAsync({
        type: 'base64',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });
      const outputUri = `${FileSystem.cacheDirectory}booprog_catalog_template_${Date.now()}.xlsx`;
      await FileSystem.writeAsStringAsync(outputUri, outputBase64, { encoding: FileSystem.EncodingType.Base64 });
      await shareFile(
        outputUri,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'مشاركة كتالوج Excel المطابق للقالب',
        'xlsx'
      );
    } catch {
      Alert.alert('تعذر إنشاء Excel', 'حدثت مشكلة أثناء تجهيز نسخة القالب. جرّب مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const toggleInvoiceProduct = (id: string) => {
    setInvoiceSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
    setInvoiceQuantities((current) => ({ ...current, [id]: current[id] || '1' }));
  };

  const setInvoiceQuantity = (id: string, value: string) => {
    setInvoiceQuantities((current) => ({ ...current, [id]: value.replace(/[^0-9]/g, '') || '1' }));
  };

  const saveInvoiceRecord = async (
    list: Product[],
    quantities: Record<string, string>,
    totalAmount: number,
    totalPieces: number
  ) => {
    const record: InvoiceRecord = {
      id: `${Date.now()}`,
      createdAt: new Date().toISOString(),
      customerName: invoiceCustomerName.trim(),
      totalAmount,
      totalPieces,
      items: list.map((item) => ({
        productId: item.id,
        name: item.name,
        quantity: Math.max(1, Number(quantities[item.id]) || 1),
        price: Number((item.price || '0').replace(',', '.')) || 0,
        costPrice: Number((item.costPrice || '0').replace(',', '.')) || 0,
      })),
    };
    const next = [record, ...invoiceHistory];
    setInvoiceHistory(next);
    await AsyncStorage.setItem(INVOICE_HISTORY_KEY, JSON.stringify(next));
  };

  const exportInvoiceImage = async () => {
    const list = products.filter((item) => invoiceSelectedIds.includes(item.id));
    if (!list.length) {
      Alert.alert('الفاتورة فارغة', 'اختار منتجًا واحدًا على الأقل من الكتالوج.');
      return;
    }
    setBusy(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const uri = await captureRef(invoicePreviewRef.current, { format: 'png', quality: 1, result: 'tmpfile' });
      let totalAmount = 0;
      let totalPieces = 0;
      list.forEach((item) => {
        const quantity = Math.max(1, Number(invoiceQuantities[item.id]) || 1);
        totalAmount += quantity * (Number((item.price || '0').replace(',', '.')) || 0);
        totalPieces += quantity * Math.max(1, Number(item.packCount) || 1);
      });
      await saveInvoiceRecord(list, invoiceQuantities, totalAmount, totalPieces);
      await shareFile(uri, 'image/png', 'مشاركة الفاتورة كصورة', 'png');
    } catch {
      Alert.alert('تعذر مشاركة الصورة', 'جرّب فتح شاشة الفاتورة مرة أخرى ثم اضغط مشاركة الصورة.');
    } finally {
      setBusy(false);
    }
  };

  const exportPurchaseInvoice = async () => {
    const list = products.filter((item) => invoiceSelectedIds.includes(item.id));
    if (!list.length) {
      Alert.alert('الفاتورة فارغة', 'اختار منتجًا واحدًا على الأقل من الكتالوج.');
      return;
    }
    setBusy(true);
    try {
      const logoAsset = Asset.fromModule(require('./assets/logo.png'));
      await logoAsset.downloadAsync();
      const logoBase64 = await FileSystem.readAsStringAsync(logoAsset.localUri || logoAsset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const cards = list.map((item, index) => {
        const qty = Math.max(1, Number(invoiceQuantities[item.id]) || 1);
        const cost = Number((item.costPrice || '0').replace(',', '.')) || 0;
        return `<article><h2>${index + 1}. ${escapeHtml(item.name)}</h2><div>الكمية: ${qty}</div><div>سعر التكلفة: ${
          cost ? `${cost} جنيه` : 'غير محدد'
        }</div><div class="total">الإجمالي: ${(qty * cost).toFixed(2)} جنيه</div></article>`;
      });
      const total = list.reduce(
        (sum, item) =>
          sum +
          Math.max(1, Number(invoiceQuantities[item.id]) || 1) *
            (Number((item.costPrice || '0').replace(',', '.')) || 0),
        0
      );
      const html = `<html dir="rtl"><head><meta charset="utf-8"><style>body{font-family:sans-serif;color:#171923;padding:22px}header{text-align:center;border-bottom:3px solid #e3484d;padding-bottom:14px}h1{color:#d94248}.meta{background:#f6f7f9;padding:12px;border-radius:10px;line-height:2}article{border:1px solid #ddd;border-radius:12px;padding:14px;margin-top:12px;line-height:2}.total{color:#d94248;font-weight:bold;border-top:1px solid #ddd;padding-top:5px}.summary{border-top:3px solid #e3484d;margin-top:18px;padding-top:12px;font-size:18px}</style></head><body><header><img src="data:image/png;base64,${logoBase64}" style="width:90px;height:90px"/><h1>فاتورة مشتريات</h1><div>Bo0 Factory • مــنتجــك من MrBoO</div></header><div class="meta">اسم المورد: ${escapeHtml(
        invoiceCustomerName || '—'
      )}<br/>التاريخ: ${escapeHtml(invoiceDate || '—')}<br/>العنوان: ${escapeHtml(
        invoiceAddress || '—'
      )}<br/>رقم الهاتف: ${escapeHtml(invoicePhone || '—')}</div>${cards.join(
        ''
      )}<div class="summary">إجمالي المشتريات: ${total.toFixed(2)} جنيه</div></body></html>`;
      const file = await Print.printToFileAsync({ html });
      await shareFile(file.uri, 'application/pdf', 'مشاركة فاتورة المشتريات', 'pdf');
    } catch {
      Alert.alert('تعذر إنشاء فاتورة المشتريات', 'تأكد من وجود بيانات صحيحة ثم جرّب مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const exportInvoice = async () => {
    const list = products.filter((item) => invoiceSelectedIds.includes(item.id));
    if (!list.length) {
      Alert.alert('الفاتورة فارغة', 'اختار منتجًا واحدًا على الأقل من الكتالوج.');
      return;
    }
    setBusy(true);
    try {
      const logoAsset = Asset.fromModule(require('./assets/logo.png'));
      await logoAsset.downloadAsync();
      const logoBase64 = await FileSystem.readAsStringAsync(logoAsset.localUri || logoAsset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      let totalAmount = 0;
      let totalPieces = 0;
      const cards: string[] = [];
      for (const item of list) {
        const quantity = Math.max(1, Number(invoiceQuantities[item.id]) || 1);
        const price = Number((item.price || '0').replace(',', '.')) || 0;
        const pack = Math.max(1, Number(item.packCount) || 1);
        const lineTotal = quantity * price;
        totalAmount += lineTotal;
        totalPieces += quantity * pack;
        const image = await makePdfImage(item.imageUri);
        cards.push(
          `<article><h2>${escapeHtml(item.name)}</h2><div class="photo">${image}</div><div class="line"><b>الكمية:</b> ${quantity}</div><div class="line"><b>السعر:</b> ${
            price ? `${price} جنيه` : 'عند الطلب'
          }</div><div class="line total"><b>الإجمالي:</b> ${lineTotal.toFixed(2)} جنيه</div></article>`
        );
      }
      await saveInvoiceRecord(list, invoiceQuantities, totalAmount, totalPieces);
      const piecePrice = totalPieces ? totalAmount / totalPieces : 0;
      const dozenPrice = totalPieces ? totalAmount / (totalPieces / 12) : 0;
      const html = `<html dir="rtl"><head><meta charset="utf-8"><style>body{font-family:Arial;color:#171923;padding:22px;background:#fff}.head{text-align:center;border-bottom:3px solid #e3484d;padding-bottom:14px}.logo{width:92px;height:92px;object-fit:contain}.brand{color:#d94248;font-size:18px;font-weight:bold;margin-top:5px}.slogan{font-size:16px;margin-top:4px}.meta{background:#f6f7f9;border-radius:10px;padding:12px;margin:16px 0;line-height:1.9;text-align:right}.meta b{color:#d94248}article{border:1px solid #d9dce3;border-radius:12px;padding:12px;margin-bottom:14px;page-break-inside:avoid}.photo{text-align:center;height:190px;margin:5px 0 10px}.photo img{max-width:100%;max-height:190px}.line{border-top:1px solid #eceef2;padding:7px 0;font-size:15px}.total{color:#d94248;font-weight:bold}.summary{border-top:3px solid #e3484d;margin-top:20px;padding-top:13px;background:#fff4f4;border-radius:10px;padding:14px}.summary div{padding:5px 0;font-size:16px}</style></head><body><header class="head"><img class="logo" src="data:image/png;base64,${logoBase64}"/><div class="brand">Bo0 Factory</div><div class="slogan">مــنتجــك من MrBoO</div></header><section class="meta"><div><b>اسم العميل:</b> ${escapeHtml(
        invoiceCustomerName || '—'
      )}</div><div><b>التاريخ:</b> ${escapeHtml(invoiceDate || '—')}</div><div><b>العنوان:</b> ${escapeHtml(
        invoiceAddress || '—'
      )}</div><div><b>رقم الهاتف:</b> ${escapeHtml(invoicePhone || '—')}</div></section>${cards.join(
        ''
      )}<section class="summary"><div><b>متوسط سعر الدستة:</b> ${dozenPrice.toFixed(
        2
      )} جنيه</div><div><b>عدد القطع:</b> ${totalPieces}</div><div><b>سعر القطعة:</b> ${piecePrice.toFixed(
        2
      )} جنيه</div><div><b>إجمالي الفاتورة:</b> ${totalAmount.toFixed(2)} جنيه</div></section></body></html>`;
      const file = await Print.printToFileAsync({ html });
      await shareFile(file.uri, 'application/pdf', 'مشاركة الفاتورة', 'pdf');
    } catch {
      Alert.alert('تعذر إنشاء الفاتورة', 'تأكد من وجود صور محفوظة ثم جرّب مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const clearExportCache = async () => {
    try {
      const files = await FileSystem.readDirectoryAsync(FileSystem.cacheDirectory || '');
      await Promise.all(
        files
          .filter((name) => name.startsWith('booprog_share_'))
          .map((name) => FileSystem.deleteAsync(`${FileSystem.cacheDirectory}${name}`, { idempotent: true }))
      );
      Alert.alert('تم التنظيف', 'تم حذف نسخ المشاركة المؤقتة فقط، والمنتجات والصور الأصلية لم تتأثر.');
    } catch {
      Alert.alert('تعذر التنظيف', 'جرّب مرة أخرى من شاشة الإعدادات.');
    }
  };

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('الكل');
    setMinPriceFilter('');
    setMaxPriceFilter('');
  };

  const toggleApproved = async (id: string) => {
    await persist(products.map((item) => (item.id === id ? { ...item, approved: !item.approved } : item)));
  };

  const deleteProduct = (id: string) => {
    Alert.alert('حذف المنتج', 'هل تريد حذف هذا المنتج من الكتالوج؟', [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: () => persist(products.filter((item) => item.id !== id)) },
    ]);
  };

  const activeWatermarkProduct =
    products.find((p) => p.id === (watermarkQueue[watermarkIndex] || selectedProductIds[0])) || null;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View style={styles.brandBlock}>
          <Image source={require('./assets/logo.png')} style={styles.brandLogo} />
          <View>
            <Text style={styles.kicker}>Bo0 • Factory</Text>
            <Text style={styles.title}>مصنع منتجك</Text>
          </View>
        </View>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{products.length} منتج</Text>
        </View>
      </View>
      <View style={styles.body}>
        {tab === 'catalog' && (
          <CatalogScreen
            {...{
              products,
              visibleProducts,
              categories,
              incomingDrafts,
              updateIncomingDraft,
              saveIncomingDrafts,
              dismissIncoming: () => {
                setIncomingDrafts([]);
                AsyncStorage.removeItem(INCOMING_DRAFTS_KEY);
                clearSharedPayloads();
              },
              draftImage,
              draftName,
              draftPrice,
              draftCostPrice,
              setDraftCostPrice,
              draftCategory,
              draftPackCount,
              draftCartonCount,
              draftNotes,
              editingId,
              searchQuery,
              categoryFilter,
              minPriceFilter,
              maxPriceFilter,
              selectedProductIds,
              bulkEditOpen,
              setBulkEditOpen,
              bulkPrice,
              setBulkPrice,
              bulkCostPrice,
              setBulkCostPrice,
              bulkNameAppend,
              setBulkNameAppend,
              bulkCategoryAppend,
              setBulkCategoryAppend,
              bulkPackCount,
              setBulkPackCount,
              bulkCartonCount,
              setBulkCartonCount,
              bulkNotesAppend,
              setBulkNotesAppend,
              applyBulkEdit,
              toggleSelectAll,
              startBulkCrop,
              startWatermark,
              setSearchQuery,
              setCategoryFilter,
              setMinPriceFilter,
              setMaxPriceFilter,
              setEditingId,
              cancelEdit,
              setDraftName,
              setDraftPrice,
              setDraftCategory,
              setDraftPackCount,
              setDraftCartonCount,
              setDraftNotes,
              chooseImage,
              saveProduct,
              editProduct,
              toggleApproved,
              toggleSelected,
              bulkApprove,
              bulkDelete,
              deleteProduct,
              shareProduct,
              exportPdf,
              exportCsv,
              exportInvoice,
              exportTemplateXlsx,
              busy,
              setTab,
            }}
          />
        )}
        {tab === 'invoice' && (
          <InvoiceScreen
            mode="invoice"
            {...{
              products,
              invoiceCustomerName,
              setInvoiceCustomerName,
              invoiceDate,
              setInvoiceDate,
              invoiceAddress,
              setInvoiceAddress,
              invoicePhone,
              setInvoicePhone,
              invoiceSelectedIds,
              invoiceQuantities,
              toggleInvoiceProduct,
              setInvoiceQuantity,
              exportInvoice,
              exportPurchaseInvoice,
              exportInvoiceImage,
              invoicePreviewRef,
              busy,
              setTab,
            }}
          />
        )}
        {tab === 'purchase' && (
          <InvoiceScreen
            mode="purchase"
            {...{
              products,
              invoiceCustomerName,
              setInvoiceCustomerName,
              invoiceDate,
              setInvoiceDate,
              invoiceAddress,
              setInvoiceAddress,
              invoicePhone,
              setInvoicePhone,
              invoiceSelectedIds,
              invoiceQuantities,
              toggleInvoiceProduct,
              setInvoiceQuantity,
              exportInvoice,
              exportPurchaseInvoice,
              exportInvoiceImage,
              invoicePreviewRef,
              busy,
              setTab,
            }}
          />
        )}
        {tab === 'reports' && <ReportsScreen history={invoiceHistory} />}
        {tab === 'crop' && (
          <CropScreen
            {...{
              cropImage,
              cropBox,
              sourceSize,
              setCropBox,
              adjustCrop,
              chooseImage,
              applyCrop,
              busy,
              bulkProgress: bulkCropQueue.length ? `${bulkCropIndex + 1} / ${bulkCropQueue.length}` : '',
            }}
          />
        )}
        {tab === 'watermark' && (
          <WatermarkScreen
            {...{
              product: activeWatermarkProduct,
              queueProgress: watermarkQueue.length ? `${watermarkIndex + 1} / ${watermarkQueue.length}` : '',
              watermarkText,
              setWatermarkText,
              watermarkPosition,
              setWatermarkPosition,
              watermarkOpacity,
              setWatermarkOpacity,
              watermarkCanvasRef,
              applyWatermarkAction,
              busy,
              onBack: () => {
                setWatermarkQueue([]);
                setWatermarkIndex(0);
                setTab('catalog');
              },
            }}
          />
        )}
        {tab === 'settings' && (
          <SettingsScreen products={products} clearExportCache={clearExportCache} resetFilters={resetFilters} />
        )}
      </View>
      <View style={styles.nav}>
        <NavButton icon="🗂️" label="الكتالوج" active={tab === 'catalog'} onPress={() => setTab('catalog')} />
        <NavButton
          icon="🧾"
          label="عمل فاتورة"
          active={tab === 'invoice' || tab === 'purchase'}
          onPress={() => setTab('invoice')}
        />
        <NavButton icon="📊" label="التقارير" active={tab === 'reports'} onPress={() => setTab('reports')} />
        <NavButton icon="✂️" label="قص صورة" active={tab === 'crop'} onPress={() => chooseImage(true)} />
        <NavButton icon="⚙️" label="الإعدادات" active={tab === 'settings'} onPress={() => setTab('settings')} />
      </View>
    </SafeAreaView>
  );
}

function WatermarkScreen({
  product,
  queueProgress,
  watermarkText,
  setWatermarkText,
  watermarkPosition,
  setWatermarkPosition,
  watermarkOpacity,
  setWatermarkOpacity,
  watermarkCanvasRef,
  applyWatermarkAction,
  busy,
  onBack,
}: any) {
  const posStyle =
    watermarkPosition === 'center'
      ? { alignSelf: 'center' as const, top: '42%' as const }
      : watermarkPosition === 'bottomLeft'
      ? { left: 16, bottom: 16 }
      : watermarkPosition === 'topRight'
      ? { right: 16, top: 16 }
      : { right: 16, bottom: 16 };

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <View style={styles.rowBetween}>
        <Text style={styles.sectionTitle}>العلامة المائية {queueProgress ? `(${queueProgress})` : ''}</Text>
        <Pressable onPress={onBack}>
          <Text style={styles.delete}>رجوع</Text>
        </Pressable>
      </View>
      {product ? (
        <>
          <View ref={watermarkCanvasRef} collapsable={false} style={styles.watermarkCanvas}>
            <Image source={{ uri: product.imageUri }} style={styles.watermarkImage} resizeMode="contain" />
            <Text style={[styles.watermarkBadge, posStyle, { opacity: watermarkOpacity }]}>
              {watermarkText || 'Bo0 Factory'}
            </Text>
          </View>

          <View style={styles.panel}>
            <Text style={styles.panelTitle}>إعدادات العلامة المائية</Text>
            <TextInput
              style={styles.input}
              placeholder="نص العلامة المائية"
              placeholderTextColor="#73798a"
              value={watermarkText}
              onChangeText={setWatermarkText}
            />
            <Text style={styles.fieldLabel}>المكان</Text>
            <View style={styles.chips}>
              {(
                [
                  ['bottomRight', 'أسفل يمين'],
                  ['bottomLeft', 'أسفل يسار'],
                  ['center', 'المنتصف'],
                  ['topRight', 'أعلى يمين'],
                ] as const
              ).map(([key, label]) => (
                <Pressable
                  key={key}
                  style={[styles.chip, watermarkPosition === key && styles.chipActive]}
                  onPress={() => setWatermarkPosition(key)}
                >
                  <Text style={styles.chipText}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={[styles.zoomRow, { marginTop: 14 }]}>
              <Text style={styles.coordLabel}>الشفافية {Math.round(watermarkOpacity * 100)}%</Text>
              <Pressable
                style={styles.smallButton}
                onPress={() => setWatermarkOpacity((v: number) => Math.max(0.15, Number((v - 0.1).toFixed(2))))}
              >
                <Text style={styles.smallButtonText}>−</Text>
              </Pressable>
              <Pressable
                style={styles.smallButton}
                onPress={() => setWatermarkOpacity((v: number) => Math.min(1, Number((v + 0.1).toFixed(2))))}
              >
                <Text style={styles.smallButtonText}>＋</Text>
              </Pressable>
            </View>
          </View>

          <Pressable style={styles.primary} disabled={busy} onPress={() => applyWatermarkAction(true, false)}>
            <Text style={styles.primaryText}>{busy ? 'جاري التنفيذ...' : 'حفظ العلامة على المنتج'}</Text>
          </Pressable>
          <Pressable style={styles.secondary} disabled={busy} onPress={() => applyWatermarkAction(true, true)}>
            <Text style={styles.secondaryText}>حفظ ومشاركة PNG</Text>
          </Pressable>
        </>
      ) : (
        <Text style={styles.empty}>اختر منتجًا من الكتالوج أولًا.</Text>
      )}
    </ScrollView>
  );
}

function CatalogScreen(props: any) {
  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <Text style={styles.sectionTitle}>الكتالوج المحلي</Text>
      <Text style={styles.helper}>
        شارك صورة أو عدة صور من أي تطبيق مع Bo0 Factory، وستظهر هنا كمسودة قبل الحفظ.
      </Text>
      {props.incomingDrafts.length > 0 && <IncomingBatchPanel {...props} />}
      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={styles.statNumber}>{props.products.length}</Text>
          <Text style={styles.statLabel}>كل المنتجات</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statNumber}>{props.products.filter((item: Product) => item.approved).length}</Text>
          <Text style={styles.statLabel}>معتمد</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statNumber}>{props.incomingDrafts.length}</Text>
          <Text style={styles.statLabel}>مسودات</Text>
        </View>
      </View>
      <View style={styles.panel}>
        <View style={styles.rowBetween}>
          <Text style={styles.panelTitle}>{props.editingId ? 'تعديل المنتج' : 'إضافة منتج سريع'}</Text>
          {props.editingId && (
            <Pressable onPress={props.cancelEdit}>
              <Text style={styles.delete}>إلغاء التعديل</Text>
            </Pressable>
          )}
        </View>
        <Pressable style={styles.imagePicker} onPress={() => props.chooseImage(false)}>
          {props.draftImage ? (
            <Image source={{ uri: props.draftImage }} style={styles.draftImage} />
          ) : (
            <>
              <Text style={styles.plus}>＋</Text>
              <Text style={styles.imagePickerText}>اختر صورة المنتج</Text>
            </>
          )}
        </Pressable>
        <TextInput
          style={styles.input}
          placeholder="اسم المنتج"
          placeholderTextColor="#73798a"
          value={props.draftName}
          onChangeText={props.setDraftName}
        />
        <View style={styles.threeInputs}>
          <TextInput
            style={[styles.input, styles.thirdInput]}
            placeholder="السعر"
            placeholderTextColor="#73798a"
            keyboardType="decimal-pad"
            value={props.draftPrice}
            onChangeText={props.setDraftPrice}
          />
          <TextInput
            style={[styles.input, styles.thirdInput]}
            placeholder="عدد العبوة"
            placeholderTextColor="#73798a"
            keyboardType="number-pad"
            value={props.draftPackCount}
            onChangeText={props.setDraftPackCount}
          />
          <TextInput
            style={[styles.input, styles.thirdInput]}
            placeholder="عدد الكراتين"
            placeholderTextColor="#73798a"
            keyboardType="number-pad"
            value={props.draftCartonCount}
            onChangeText={props.setDraftCartonCount}
          />
        </View>
        <TextInput
          style={styles.input}
          placeholder="سعر التكلفة (اختياري)"
          placeholderTextColor="#73798a"
          keyboardType="decimal-pad"
          value={props.draftCostPrice}
          onChangeText={props.setDraftCostPrice}
        />
        <Text style={styles.fieldLabel}>اختار التصنيف أو اكتب نوعًا جديدًا</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {props.categories
            .filter((category: string) => category !== 'الكل')
            .map((category: string) => (
              <Pressable
                key={category}
                style={[styles.chip, props.draftCategory === category && styles.chipActive]}
                onPress={() => props.setDraftCategory(category)}
              >
                <Text style={styles.chipText}>{category}</Text>
              </Pressable>
            ))}
        </ScrollView>
        <TextInput
          style={styles.input}
          placeholder="نوع جديد (مثال: توك)"
          placeholderTextColor="#73798a"
          value={
            props.draftCategory === 'أخرى' || !props.categories.includes(props.draftCategory) ? props.draftCategory : ''
          }
          onChangeText={props.setDraftCategory}
        />
        <TextInput
          style={[styles.input, styles.notes]}
          placeholder="المقاسات والألوان والخامة"
          placeholderTextColor="#73798a"
          multiline
          value={props.draftNotes}
          onChangeText={props.setDraftNotes}
        />
        <Pressable style={styles.primary} onPress={props.saveProduct}>
          <Text style={styles.primaryText}>{props.editingId ? 'حفظ تعديل المنتج' : 'حفظ المنتج'}</Text>
        </Pressable>
      </View>
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>بحث وتنظيم الكتالوج</Text>
        <TextInput
          style={styles.input}
          placeholder="ابحث بالاسم أو التصنيف أو الملاحظات"
          placeholderTextColor="#73798a"
          value={props.searchQuery}
          onChangeText={props.setSearchQuery}
        />
        <View style={styles.twoInputs}>
          <TextInput
            style={[styles.input, styles.halfInput]}
            placeholder="من سعر"
            placeholderTextColor="#73798a"
            keyboardType="decimal-pad"
            value={props.minPriceFilter}
            onChangeText={props.setMinPriceFilter}
          />
          <TextInput
            style={[styles.input, styles.halfInput]}
            placeholder="أقل من سعر"
            placeholderTextColor="#73798a"
            keyboardType="decimal-pad"
            value={props.maxPriceFilter}
            onChangeText={props.setMaxPriceFilter}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {props.categories.map((category: string) => (
            <Pressable
              key={category}
              style={[styles.chip, props.categoryFilter === category && styles.chipActive]}
              onPress={() => props.setCategoryFilter(category)}
            >
              <Text style={styles.chipText}>{category}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <View style={styles.rowBetween}>
        <Text style={styles.sectionTitle}>
          المنتجات ({props.visibleProducts.length}/{props.products.length})
        </Text>
        <Pressable onPress={() => props.exportPdf(false, false)}>
          <Text style={styles.link}>PDF صور</Text>
        </Pressable>
      </View>
      <View style={styles.exportRow}>
        <Pressable style={styles.secondarySmall} onPress={props.exportTemplateXlsx}>
          <Text style={styles.secondaryText}>Excel القالب</Text>
        </Pressable>
        <Pressable style={styles.secondarySmall} onPress={() => props.exportPdf(false, true)}>
          <Text style={styles.secondaryText}>جدول PDF</Text>
        </Pressable>
        <Pressable style={styles.secondarySmall} onPress={() => props.setTab('invoice')}>
          <Text style={styles.secondaryText}>عمل فاتورة</Text>
        </Pressable>
        <Pressable style={styles.secondarySmall} onPress={props.exportCsv}>
          <Text style={styles.secondaryText}>CSV</Text>
        </Pressable>
        <Pressable style={styles.secondarySmall} onPress={() => props.exportPdf(true, false)}>
          <Text style={styles.secondaryText}>المعتمد</Text>
        </Pressable>
      </View>
      {props.selectedProductIds.length > 0 && (
        <View style={[styles.bulkBar, { flexWrap: 'wrap' }]}>
          <Text style={styles.bulkText}>تم تحديد {props.selectedProductIds.length}</Text>
          <Pressable onPress={props.toggleSelectAll}>
            <Text style={styles.link}>
              {props.selectedProductIds.length === props.visibleProducts.length ? 'إلغاء الكل' : 'تحديد الكل'}
            </Text>
          </Pressable>
          <Pressable onPress={props.startBulkCrop}>
            <Text style={styles.link}>قص</Text>
          </Pressable>
          <Pressable onPress={props.startWatermark}>
            <Text style={styles.link}>علامة مائية</Text>
          </Pressable>
          <Pressable onPress={() => props.setBulkEditOpen(!props.bulkEditOpen)}>
            <Text style={styles.link}>{props.bulkEditOpen ? 'إغلاق التعديل' : 'تعديل جماعي'}</Text>
          </Pressable>
          <Pressable onPress={() => props.exportPdf(false, false, props.selectedProductIds)}>
            <Text style={styles.link}>PDF المحدد</Text>
          </Pressable>
          <Pressable onPress={props.bulkApprove}>
            <Text style={styles.approved}>اعتماد الكل</Text>
          </Pressable>
          <Pressable onPress={props.bulkDelete}>
            <Text style={styles.delete}>حذف الكل</Text>
          </Pressable>
        </View>
      )}
      {props.bulkEditOpen && props.selectedProductIds.length > 0 && <BulkEditPanel {...props} />}
      {props.visibleProducts.map((item: Product) => (
        <View
          style={[styles.product, props.selectedProductIds.includes(item.id) && styles.productSelected]}
          key={item.id}
        >
          <Pressable style={styles.selectBox} onPress={() => props.toggleSelected(item.id)}>
            <Text style={props.selectedProductIds.includes(item.id) ? styles.selectedMark : styles.action}>
              {props.selectedProductIds.includes(item.id) ? '✓' : '○'}
            </Text>
          </Pressable>
          <Image source={{ uri: item.imageUri }} style={styles.productImage} />
          <View style={styles.productInfo}>
            <Text style={styles.productName}>{item.name}</Text>
            <Text style={styles.price}>
              {item.price || 'السعر عند الطلب'} جنيه {item.piecePrice ? `• القطعة ${item.piecePrice}` : ''}
            </Text>
            <Text style={styles.productNotes} numberOfLines={2}>
              {item.category || 'أخرى'} • {item.packCount || '1'} عبوة • {item.cartonCount || '1'} كرتونة
              {item.notes ? ` • ${item.notes}` : ''}
            </Text>
            <View style={styles.actions}>
              <Pressable onPress={() => props.toggleApproved(item.id)}>
                <Text style={item.approved ? styles.approved : styles.action}>
                  {item.approved ? '✓ معتمد' : 'اعتماد'}
                </Text>
              </Pressable>
              <Pressable onPress={() => props.editProduct(item)}>
                <Text style={styles.link}>تعديل</Text>
              </Pressable>
              <Pressable onPress={() => props.shareProduct(item)}>
                <Text style={styles.link}>مشاركة</Text>
              </Pressable>
              <Pressable onPress={() => props.deleteProduct(item.id)}>
                <Text style={styles.delete}>حذف</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ))}
      {!props.visibleProducts.length && (
        <Text style={styles.empty}>
          {props.products.length ? 'لا توجد نتائج بهذا البحث أو التصنيف.' : 'لسه مفيش منتجات. ابدأ بإضافة أول صورة.'}
        </Text>
      )}
    </ScrollView>
  );
}

function BulkEditPanel(props: any) {
  return (
    <View style={styles.bulkEditPanel}>
      <Text style={styles.panelTitle}>تعديل جماعي آمن</Text>
      <Text style={styles.helper}>
        الخانات الرقمية تستبدل القيمة. الاسم والملاحظات والتصنيف يضافوا على الأصل من غير حذف الكلام القديم.
      </Text>
      <View style={styles.twoInputs}>
        <TextInput
          style={[styles.input, styles.halfInput]}
          placeholder="سعر جديد"
          placeholderTextColor="#73798a"
          keyboardType="decimal-pad"
          value={props.bulkPrice}
          onChangeText={props.setBulkPrice}
        />
        <TextInput
          style={[styles.input, styles.halfInput]}
          placeholder="سعر تكلفة جديد"
          placeholderTextColor="#73798a"
          keyboardType="decimal-pad"
          value={props.bulkCostPrice}
          onChangeText={props.setBulkCostPrice}
        />
      </View>
      <View style={styles.twoInputs}>
        <TextInput
          style={[styles.input, styles.halfInput]}
          placeholder="عدد العبوة الجديد"
          placeholderTextColor="#73798a"
          keyboardType="number-pad"
          value={props.bulkPackCount}
          onChangeText={props.setBulkPackCount}
        />
        <TextInput
          style={[styles.input, styles.halfInput]}
          placeholder="عدد الكراتين الجديد"
          placeholderTextColor="#73798a"
          keyboardType="number-pad"
          value={props.bulkCartonCount}
          onChangeText={props.setBulkCartonCount}
        />
      </View>
      <TextInput
        style={styles.input}
        placeholder="إضافة على التصنيف"
        placeholderTextColor="#73798a"
        value={props.bulkCategoryAppend}
        onChangeText={props.setBulkCategoryAppend}
      />
      <TextInput
        style={styles.input}
        placeholder="كلمة أو وصف يضاف على اسم كل منتج"
        placeholderTextColor="#73798a"
        value={props.bulkNameAppend}
        onChangeText={props.setBulkNameAppend}
      />
      <TextInput
        style={[styles.input, styles.notes]}
        placeholder="ملاحظة تضاف على ملاحظات كل منتج"
        placeholderTextColor="#73798a"
        multiline
        value={props.bulkNotesAppend}
        onChangeText={props.setBulkNotesAppend}
      />
      <View style={styles.twoInputs}>
        <Pressable style={[styles.primary, styles.halfButton]} onPress={props.applyBulkEdit}>
          <Text style={styles.primaryText}>تطبيق على المحدد</Text>
        </Pressable>
        <Pressable style={[styles.secondary, styles.halfButton]} onPress={() => props.setBulkEditOpen(false)}>
          <Text style={styles.secondaryText}>إلغاء</Text>
        </Pressable>
      </View>
    </View>
  );
}

function IncomingBatchPanel({ incomingDrafts, updateIncomingDraft, saveIncomingDrafts, dismissIncoming }: any) {
  return (
    <View style={styles.incomingPanel}>
      <View style={styles.rowBetween}>
        <Text style={styles.panelTitle}>📥 صور وصلت من المشاركة ({incomingDrafts.length})</Text>
        <Pressable onPress={dismissIncoming}>
          <Text style={styles.delete}>إلغاء</Text>
        </Pressable>
      </View>
      <Text style={styles.helper}>
        املأ بيانات كل صورة على حدة. البيانات والصور تحفظ تلقائيًا، وتظل موجودة حتى لو خرجت من التطبيق، ثم اضغط حفظ الكل
        لإضافتها كصفوف مستقلة.
      </Text>
      {incomingDrafts.map((draft: IncomingDraft, index: number) => (
        <View style={styles.incomingCard} key={draft.id}>
          <View style={styles.incomingHeader}>
            <Image source={{ uri: draft.imageUri }} style={styles.incomingImage} />
            <Text style={styles.incomingTitle}>الصورة {index + 1}</Text>
          </View>
          <TextInput
            style={styles.input}
            placeholder="اسم المنتج / العنوان"
            placeholderTextColor="#73798a"
            value={draft.name}
            onChangeText={(value) => updateIncomingDraft(draft.id, 'name', value)}
          />
          <View style={styles.threeInputs}>
            <TextInput
              style={[styles.input, styles.thirdInput]}
              placeholder="السعر"
              placeholderTextColor="#73798a"
              keyboardType="decimal-pad"
              value={draft.price}
              onChangeText={(value) => updateIncomingDraft(draft.id, 'price', value)}
            />
            <TextInput
              style={[styles.input, styles.thirdInput]}
              placeholder="عدد العبوة"
              placeholderTextColor="#73798a"
              keyboardType="number-pad"
              value={draft.packCount}
              onChangeText={(value) => updateIncomingDraft(draft.id, 'packCount', value)}
            />
            <TextInput
              style={[styles.input, styles.thirdInput]}
              placeholder="عدد الكراتين"
              placeholderTextColor="#73798a"
              keyboardType="number-pad"
              value={draft.cartonCount}
              onChangeText={(value) => updateIncomingDraft(draft.id, 'cartonCount', value)}
            />
          </View>
          <TextInput
            style={styles.input}
            placeholder="سعر التكلفة (اختياري)"
            placeholderTextColor="#73798a"
            keyboardType="decimal-pad"
            value={draft.costPrice}
            onChangeText={(value) => updateIncomingDraft(draft.id, 'costPrice', value)}
          />
          <TextInput
            style={styles.input}
            placeholder="التصنيف (مثال: اكسسوار)"
            placeholderTextColor="#73798a"
            value={draft.category}
            onChangeText={(value) => updateIncomingDraft(draft.id, 'category', value)}
          />
          <TextInput
            style={[styles.input, styles.notes]}
            placeholder="الملاحظات / المقاسات / الألوان / الخامة"
            placeholderTextColor="#73798a"
            multiline
            value={draft.notes}
            onChangeText={(value) => updateIncomingDraft(draft.id, 'notes', value)}
          />
        </View>
      ))}
      <Pressable style={styles.primary} onPress={saveIncomingDrafts}>
        <Text style={styles.primaryText}>حفظ كل الصور كصفوف جديدة</Text>
      </Pressable>
    </View>
  );
}

function InvoiceScreen(props: any) {
  const isPurchase = props.mode === 'purchase';
  const selected = props.products.filter((item: Product) => props.invoiceSelectedIds.includes(item.id));
  const total = selected.reduce((sum: number, item: Product) => {
    const unit = isPurchase
      ? Number((item.costPrice || '0').replace(',', '.')) || 0
      : Number((item.price || '0').replace(',', '.')) || 0;
    return sum + Math.max(1, Number(props.invoiceQuantities[item.id]) || 1) * unit;
  }, 0);
  const pieces = selected.reduce(
    (sum: number, item: Product) =>
      sum + Math.max(1, Number(props.invoiceQuantities[item.id]) || 1) * Math.max(1, Number(item.packCount) || 1),
    0
  );
  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <Text style={styles.sectionTitle}>{isPurchase ? 'فاتورة مشتريات' : 'عمل فاتورة'}</Text>
      <Text style={styles.helper}>
        اختار المنتجات واكتب البيانات. معاينة الفاتورة تحتفظ بالعربي كما هو، وتقدر تشاركها PDF أو صورة PNG.
      </Text>
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>{isPurchase ? 'بيانات المورد' : 'بيانات العميل'}</Text>
        <TextInput
          style={styles.input}
          placeholder={isPurchase ? 'اسم المورد' : 'اسم العميل'}
          placeholderTextColor="#73798a"
          value={props.invoiceCustomerName}
          onChangeText={props.setInvoiceCustomerName}
        />
        <TextInput
          style={styles.input}
          placeholder="التاريخ"
          placeholderTextColor="#73798a"
          value={props.invoiceDate}
          onChangeText={props.setInvoiceDate}
        />
        <TextInput
          style={styles.input}
          placeholder="العنوان"
          placeholderTextColor="#73798a"
          value={props.invoiceAddress}
          onChangeText={props.setInvoiceAddress}
        />
        <TextInput
          style={styles.input}
          placeholder="رقم الهاتف"
          placeholderTextColor="#73798a"
          keyboardType="phone-pad"
          value={props.invoicePhone}
          onChangeText={props.setInvoicePhone}
        />
      </View>
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>اختيار منتجات الفاتورة</Text>
        {!props.products.length && <Text style={styles.empty}>أضف منتجات إلى الكتالوج أولًا.</Text>}
        {props.products.map((item: Product) => {
          const checked = props.invoiceSelectedIds.includes(item.id);
          return (
            <View style={[styles.invoiceProduct, checked && styles.productSelected]} key={item.id}>
              <Pressable style={styles.selectBox} onPress={() => props.toggleInvoiceProduct(item.id)}>
                <Text style={checked ? styles.selectedMark : styles.action}>{checked ? '✓' : '○'}</Text>
              </Pressable>
              <Image source={{ uri: item.imageUri }} style={styles.invoiceThumb} />
              <View style={styles.productInfo}>
                <Text style={styles.productName}>{item.name}</Text>
                <Text style={styles.price}>
                  {isPurchase ? item.costPrice || 'غير محدد' : item.price || 'السعر عند الطلب'} جنيه
                </Text>
                {checked && (
                  <TextInput
                    style={styles.quantityInput}
                    keyboardType="number-pad"
                    value={props.invoiceQuantities[item.id] || '1'}
                    onChangeText={(value) => props.setInvoiceQuantity(item.id, value)}
                    placeholder="الكمية"
                    placeholderTextColor="#73798a"
                  />
                )}
              </View>
            </View>
          );
        })}
      </View>
      <View ref={props.invoicePreviewRef} collapsable={false} style={styles.invoiceCanvas}>
        <Image source={require('./assets/logo.png')} style={styles.invoiceLogo} />
        <Text style={styles.invoiceBrand}>Bo0 Factory</Text>
        <Text style={styles.invoiceSlogan}>مــنتجــك من MrBoO</Text>
        <View style={styles.invoiceMeta}>
          <Text style={styles.invoiceText}>
            {isPurchase ? 'اسم المورد' : 'اسم العميل'}: {props.invoiceCustomerName || '—'}
          </Text>
          <Text style={styles.invoiceText}>التاريخ: {props.invoiceDate || '—'}</Text>
          <Text style={styles.invoiceText}>العنوان: {props.invoiceAddress || '—'}</Text>
          <Text style={styles.invoiceText}>رقم الهاتف: {props.invoicePhone || '—'}</Text>
        </View>
        {selected.map((item: Product) => {
          const quantity = Math.max(1, Number(props.invoiceQuantities[item.id]) || 1);
          const price = isPurchase
            ? Number((item.costPrice || '0').replace(',', '.')) || 0
            : Number((item.price || '0').replace(',', '.')) || 0;
          return (
            <View style={styles.invoiceCanvasItem} key={item.id}>
              <Text style={styles.invoiceItemName}>{item.name}</Text>
              <Image source={{ uri: item.imageUri }} style={styles.invoiceCanvasImage} />
              <Text style={styles.invoiceText}>الكمية: {quantity}</Text>
              <Text style={styles.invoiceText}>السعر: {price ? `${price} جنيه` : 'عند الطلب'}</Text>
              <Text style={styles.invoiceTotal}>الإجمالي: {(quantity * price).toFixed(2)} جنيه</Text>
            </View>
          );
        })}
        <View style={styles.invoiceCanvasSummary}>
          <Text style={styles.invoiceText}>
            متوسط سعر الدستة: {pieces ? (total / (pieces / 12)).toFixed(2) : '0.00'} جنيه
          </Text>
          <Text style={styles.invoiceText}>عدد القطع: {pieces}</Text>
          <Text style={styles.invoiceText}>سعر القطعة: {pieces ? (total / pieces).toFixed(2) : '0.00'} جنيه</Text>
          <Text style={styles.invoiceTotal}>إجمالي الفاتورة: {total.toFixed(2)} جنيه</Text>
        </View>
      </View>
      {selected.length > 0 && (
        <View style={styles.invoiceSummary}>
          <Text style={styles.panelTitle}>تم اختيار {selected.length} منتج</Text>
          <Pressable
            style={styles.primary}
            onPress={isPurchase ? props.exportPurchaseInvoice : props.exportInvoice}
            disabled={props.busy}
          >
            <Text style={styles.primaryText}>
              {props.busy
                ? 'جاري تجهيز الفاتورة...'
                : isPurchase
                ? 'تصدير PDF فاتورة المشتريات'
                : 'مشاركة PDF الفاتورة'}
            </Text>
          </Pressable>
          {!isPurchase && (
            <Pressable style={styles.secondary} onPress={() => props.setTab('purchase')}>
              <Text style={styles.secondaryText}>فاتورة مشتريات</Text>
            </Pressable>
          )}
          <Pressable style={styles.secondary} onPress={props.exportInvoiceImage} disabled={props.busy}>
            <Text style={styles.secondaryText}>مشاركة الفاتورة كصورة PNG</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

function CropScreen({ cropImage, cropBox, sourceSize, setCropBox, adjustCrop, chooseImage, applyCrop, busy, bulkProgress }: any) {
  const [frameSize, setFrameSize] = useState({ width: 1, height: 330 });
  const [cropZoom, setCropZoom] = useState(1);
  const dragStart = useRef({ x: 0, y: 0 });
  const imageRect = useMemo(() => {
    const scale = Math.min(frameSize.width / sourceSize.width, frameSize.height / sourceSize.height) * cropZoom;
    const width = sourceSize.width * scale;
    const height = sourceSize.height * scale;
    return { scale, left: (frameSize.width - width) / 2, top: (frameSize.height - height) / 2, width, height };
  }, [cropZoom, frameSize, sourceSize]);
  const toSourcePoint = (locationX: number, locationY: number) => ({
    x: Math.max(0, Math.min(sourceSize.width, (locationX - imageRect.left) / imageRect.scale)),
    y: Math.max(0, Math.min(sourceSize.height, (locationY - imageRect.top) / imageRect.scale)),
  });
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => Boolean(cropImage),
        onPanResponderGrant: (event) => {
          dragStart.current = toSourcePoint(event.nativeEvent.locationX, event.nativeEvent.locationY);
          setCropBox({ x: dragStart.current.x, y: dragStart.current.y, width: 1, height: 1 });
        },
        onPanResponderMove: (event) => {
          const current = toSourcePoint(event.nativeEvent.locationX, event.nativeEvent.locationY);
          const x = Math.min(dragStart.current.x, current.x);
          const y = Math.min(dragStart.current.y, current.y);
          setCropBox({
            x,
            y,
            width: Math.max(1, Math.abs(current.x - dragStart.current.x)),
            height: Math.max(1, Math.abs(current.y - dragStart.current.y)),
          });
        },
      }),
    [cropImage, imageRect, sourceSize, setCropBox]
  );
  const guide = {
    left: imageRect.left + cropBox.x * imageRect.scale,
    top: imageRect.top + cropBox.y * imageRect.scale,
    width: cropBox.width * imageRect.scale,
    height: cropBox.height * imageRect.scale,
  };
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.sectionTitle}>قص الصورة بالسحب {bulkProgress ? `(${bulkProgress})` : ''}</Text>
      <Text style={styles.helper}>
        المس الصورة واسحب بإصبعك لتحديد الجزء المطلوب. الإطار الأصفر والإحداثيات بيتحدثوا تلقائيًا، والأرقام تحتها للضبط
        الدقيق فقط.
      </Text>
      {cropImage ? (
        <>
          <View
            style={styles.previewFrame}
            onLayout={(event) =>
              setFrameSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })
            }
            {...panResponder.panHandlers}
          >
            <Image
              source={{ uri: cropImage }}
              style={[
                styles.previewImage,
                {
                  position: 'absolute',
                  width: imageRect.width,
                  height: imageRect.height,
                  left: imageRect.left,
                  top: imageRect.top,
                },
              ]}
            />
            <View pointerEvents="none" style={[styles.cropGuide, guide]}>
              <View style={styles.crossH} />
              <View style={styles.crossV} />
            </View>
            <View pointerEvents="none" style={styles.dragHint}>
              <Text style={styles.dragHintText}>اسحب لتحديد القص</Text>
            </View>
          </View>
          <View style={styles.zoomRow}>
            <Text style={styles.coordLabel}>تكبير المعاينة {Math.round(cropZoom * 100)}%</Text>
            <Pressable
              style={styles.smallButton}
              onPress={() => setCropZoom((value: number) => Math.max(1, Number((value - 0.25).toFixed(2))))}
            >
              <Text style={styles.smallButtonText}>−</Text>
            </Pressable>
            <Pressable
              style={styles.smallButton}
              onPress={() => setCropZoom((value: number) => Math.min(2.5, Number((value + 0.25).toFixed(2))))}
            >
              <Text style={styles.smallButtonText}>＋</Text>
            </Pressable>
            <Pressable style={styles.resetZoom} onPress={() => setCropZoom(1)}>
              <Text style={styles.link}>إعادة</Text>
            </Pressable>
          </View>
          <Text style={styles.coordinates}>
            X1 {Math.round(cropBox.x)} • Y1 {Math.round(cropBox.y)} • X2 {Math.round(cropBox.x + cropBox.width)} • Y2{' '}
            {Math.round(cropBox.y + cropBox.height)}
          </Text>
          <View style={styles.coordGrid}>
            {(['x', 'y', 'width', 'height'] as const).map((field) => (
              <View style={styles.coordCell} key={field}>
                <Text style={styles.coordLabel}>
                  {field === 'x' ? 'بداية X' : field === 'y' ? 'بداية Y' : field === 'width' ? 'العرض' : 'الارتفاع'}
                </Text>
                <TextInput
                  style={styles.coordInput}
                  keyboardType="number-pad"
                  value={String(Math.round(cropBox[field]))}
                  onChangeText={(value) => setCropBox({ ...cropBox, [field]: Math.max(1, Number(value) || 0) })}
                />
              </View>
            ))}
          </View>
          <View style={styles.nudgeRow}>
            {(['x', 'y', 'width', 'height'] as const).map((field) => (
              <View style={styles.nudge} key={field}>
                <Text style={styles.nudgeLabel}>
                  {field === 'x' ? 'X' : field === 'y' ? 'Y' : field === 'width' ? 'العرض' : 'الطول'}
                </Text>
                <View style={styles.nudgeButtons}>
                  <Pressable style={styles.smallButton} onPress={() => adjustCrop(field, -10)}>
                    <Text style={styles.smallButtonText}>−</Text>
                  </Pressable>
                  <Pressable style={styles.smallButton} onPress={() => adjustCrop(field, 10)}>
                    <Text style={styles.smallButtonText}>＋</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
          <Pressable style={styles.primary} onPress={applyCrop} disabled={busy}>
            <Text style={styles.primaryText}>{busy ? 'جاري القص...' : 'استخراج PNG بجودة كاملة'}</Text>
          </Pressable>
        </>
      ) : (
        <Pressable style={styles.emptyCrop} onPress={() => chooseImage(true)}>
          <Text style={styles.plus}>＋</Text>
          <Text style={styles.imagePickerText}>اختر صورة لبدء القص</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function ReportsScreen({ history }: { history: InvoiceRecord[] }) {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const daily = history.filter((item) => item.createdAt.slice(0, 10) === today);
  const monthly = history.filter((item) => item.createdAt.slice(0, 7) === month);
  const sum = (items: InvoiceRecord[]) => ({
    invoices: items.length,
    amount: items.reduce((total, item) => total + item.totalAmount, 0),
    pieces: items.reduce((total, item) => total + item.totalPieces, 0),
  });
  const best = new Map<string, number>();
  monthly.forEach((invoice) =>
    invoice.items.forEach((item) => best.set(item.name, (best.get(item.name) || 0) + item.quantity))
  );
  const bestItem = [...best.entries()].sort((a, b) => b[1] - a[1])[0];
  const dailyStats = sum(daily);
  const monthlyStats = sum(monthly);
  const card = (title: string, stats: { invoices: number; amount: number; pieces: number }) => (
    <View style={styles.reportCard}>
      <Text style={styles.panelTitle}>{title}</Text>
      <View style={styles.reportStats}>
        <View>
          <Text style={styles.statNumber}>{stats.invoices}</Text>
          <Text style={styles.statLabel}>فواتير</Text>
        </View>
        <View>
          <Text style={styles.statNumber}>{stats.pieces}</Text>
          <Text style={styles.statLabel}>قطع</Text>
        </View>
        <View>
          <Text style={styles.statNumber}>{stats.amount.toFixed(2)}</Text>
          <Text style={styles.statLabel}>جنيه</Text>
        </View>
      </View>
    </View>
  );
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.sectionTitle}>تقارير المبيعات</Text>
      <Text style={styles.helper}>
        الأرقام محسوبة من الفواتير التي تم تصديرها أو مشاركتها من داخل التطبيق، وتُحفظ محليًا على الهاتف.
      </Text>
      {card('مبيعات اليوم', dailyStats)}
      {card('مبيعات الشهر الحالي', monthlyStats)}
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>اقتراح ذكي</Text>
        <Text style={styles.reportInsight}>
          {bestItem
            ? `أكثر منتج مبيعًا هذا الشهر: ${bestItem[0]} بعدد ${bestItem[1]} قطعة.`
            : 'لسه مفيش فواتير للشهر الحالي. أول فاتورة هتظهر هنا تلقائيًا.'}
        </Text>
      </View>
      {history.length === 0 && <Text style={styles.empty}>أنشئ أول فاتورة عشان يبدأ سجل التقارير.</Text>}
    </ScrollView>
  );
}

function SettingsScreen({
  products,
  clearExportCache,
  resetFilters,
}: {
  products: Product[];
  clearExportCache: () => void;
  resetFilters: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.sectionTitle}>إعدادات التطبيق</Text>
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>حفظ محلي</Text>
        <Text style={styles.helper}>المنتجات محفوظة على الهاتف تلقائيًا وعددها الآن {products.length}.</Text>
        <Text style={styles.helper}>
          المونتاج والقص والكتالوج وPDF تعمل بدون إنترنت. تحليل Gemini ورادار تيليجرام يحتاجان اتصالًا عند الاستخدام.
        </Text>
      </View>
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>أداء ومشاركة</Text>
        <Text style={styles.helper}>
          صور كتالوج PDF يتم تصغيرها مؤقتًا أثناء التصدير لتقليل استهلاك الرام، مع بقاء الصور الأصلية بدون تغيير.
        </Text>
        <Pressable style={styles.secondary} onPress={clearExportCache}>
          <Text style={styles.secondaryText}>تنظيف ملفات المشاركة المؤقتة</Text>
        </Pressable>
        <Pressable style={styles.secondary} onPress={resetFilters}>
          <Text style={styles.secondaryText}>إعادة ضبط فلاتر الكتالوج</Text>
        </Pressable>
      </View>
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>نسخة Android التجريبية</Text>
        <Text style={styles.helper}>هذه نسخة موبايل خفيفة بواجهة عربية RTL، وتعمل أوفلاين بدون قاعدة بيانات خارجية.</Text>
      </View>
    </ScrollView>
  );
}

function NavButton({
  icon,
  label,
  active,
  onPress,
}: {
  icon: string;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={[styles.navButton, active && styles.navActive]} onPress={onPress}>
      <Text style={styles.navIcon}>{icon}</Text>
      <Text style={[styles.navLabel, active && styles.navLabelActive]}>{label}</Text>
    </Pressable>
  );
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char] as string)
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  body: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandBlock: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandLogo: { width: 40, height: 40, borderRadius: 12 },
  kicker: { color: RED, fontSize: 12, fontWeight: '800', textAlign: 'right' },
  title: { color: '#fff', fontSize: 25, fontWeight: '900', textAlign: 'right' },
  badge: { backgroundColor: '#29212a', borderRadius: 18, paddingHorizontal: 13, paddingVertical: 8 },
  badgeText: { color: '#ffc3c4', fontWeight: '700' },
  scroll: { padding: 18, paddingBottom: 30 },
  sectionTitle: { color: '#fff', fontSize: 21, fontWeight: '900', textAlign: 'right', marginBottom: 5 },
  helper: { color: MUTED, textAlign: 'right', lineHeight: 21, marginBottom: 14 },
  panel: { backgroundColor: PANEL, borderRadius: 18, padding: 15, marginBottom: 16 },
  statsRow: { flexDirection: 'row-reverse', gap: 8, marginBottom: 16 },
  stat: { flex: 1, backgroundColor: '#242832', borderRadius: 14, paddingVertical: 11, alignItems: 'center' },
  statNumber: { color: '#fff', fontSize: 20, fontWeight: '900' },
  statLabel: { color: MUTED, fontSize: 11, marginTop: 2 },
  chips: { flexDirection: 'row-reverse', gap: 8, paddingBottom: 2, flexWrap: 'wrap' },
  chip: { backgroundColor: '#303542', borderRadius: 18, paddingHorizontal: 13, paddingVertical: 8 },
  chipActive: { backgroundColor: RED },
  chipText: { color: '#fff', fontWeight: '700' },
  exportRow: { flexDirection: 'row-reverse', gap: 7, marginBottom: 12 },
  secondarySmall: { flex: 1, backgroundColor: '#272b36', borderRadius: 10, paddingVertical: 11, alignItems: 'center' },
  bulkEditPanel: {
    backgroundColor: '#30252b',
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#71343e',
  },
  halfButton: { flex: 1, marginHorizontal: 4 },
  bulkBar: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 15,
    backgroundColor: '#2a2026',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  bulkText: { color: '#fff', fontWeight: '800', flex: 1 },
  productSelected: { borderWidth: 1, borderColor: '#ffd54a' },
  selectBox: { width: 25, justifyContent: 'center', alignItems: 'center' },
  selectedMark: { color: '#ffd54a', fontSize: 20, fontWeight: '900' },
  incomingPanel: {
    backgroundColor: '#2a2026',
    borderRadius: 18,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#71343e',
  },
  incomingCard: { backgroundColor: PANEL, borderRadius: 14, padding: 11, marginBottom: 12 },
  incomingHeader: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10, marginBottom: 10 },
  incomingImage: { width: 72, height: 72, borderRadius: 10, backgroundColor: '#262a34' },
  incomingTitle: { color: '#fff', fontWeight: '900', fontSize: 15 },
  twoInputs: { flexDirection: 'row-reverse', gap: 9 },
  halfInput: { flex: 1 },
  threeInputs: { flexDirection: 'row-reverse', gap: 7 },
  thirdInput: { flex: 1, paddingHorizontal: 8 },
  fieldLabel: { color: MUTED, fontSize: 12, textAlign: 'right', marginBottom: 5 },
  panelTitle: { color: '#fff', fontSize: 16, fontWeight: '800', textAlign: 'right', marginBottom: 12 },
  imagePicker: {
    height: 145,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#3a3f4e',
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
    overflow: 'hidden',
  },
  draftImage: { width: '100%', height: '100%' },
  plus: { fontSize: 34, color: RED, lineHeight: 38 },
  imagePickerText: { color: '#d9dce4', fontWeight: '700' },
  input: {
    backgroundColor: '#242832',
    color: '#fff',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 12,
    marginBottom: 9,
    textAlign: 'right',
    fontSize: 15,
  },
  notes: { minHeight: 74, textAlignVertical: 'top' },
  primary: { backgroundColor: RED, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 4 },
  primaryText: { color: '#fff', fontWeight: '900', fontSize: 15 },
  secondary: { backgroundColor: '#272b36', borderRadius: 12, paddingVertical: 12, alignItems: 'center', marginBottom: 14 },
  secondaryText: { color: '#fff', fontWeight: '800' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  link: { color: '#ff9b9e', fontWeight: '800' },
  invoiceProduct: { backgroundColor: PANEL, borderRadius: 16, padding: 11, marginBottom: 10, flexDirection: 'row', gap: 12 },
  invoiceThumb: { width: 72, height: 72, borderRadius: 10, backgroundColor: '#262a34' },
  quantityInput: {
    backgroundColor: '#242832',
    color: '#fff',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 7,
    textAlign: 'right',
    width: 110,
  },
  invoiceSummary: { backgroundColor: '#2a2026', borderRadius: 16, padding: 14, marginBottom: 16 },
  invoiceCanvas: { backgroundColor: '#fff', padding: 18, borderRadius: 12, marginBottom: 16 },
  invoiceLogo: { width: 78, height: 78, alignSelf: 'center', resizeMode: 'contain' },
  invoiceBrand: { color: '#d94248', fontSize: 18, fontWeight: '900', textAlign: 'center' },
  invoiceSlogan: { color: '#171923', fontSize: 16, fontWeight: '700', textAlign: 'center', marginBottom: 12 },
  invoiceMeta: { backgroundColor: '#f6f7f9', borderRadius: 10, padding: 10, marginBottom: 12 },
  invoiceText: { color: '#171923', textAlign: 'right', fontSize: 15, marginVertical: 3, writingDirection: 'rtl' },
  invoiceCanvasItem: { borderTopWidth: 1, borderTopColor: '#d9dce3', paddingTop: 10, marginTop: 10 },
  invoiceItemName: { color: '#171923', fontSize: 17, fontWeight: '900', textAlign: 'right', writingDirection: 'rtl' },
  invoiceCanvasImage: { width: 170, height: 150, resizeMode: 'contain', alignSelf: 'center', marginVertical: 7 },
  invoiceTotal: { color: '#d94248', fontSize: 15, fontWeight: '900', textAlign: 'right', marginTop: 4, writingDirection: 'rtl' },
  invoiceCanvasSummary: { borderTopWidth: 2, borderTopColor: '#e3484d', marginTop: 14, paddingTop: 10 },
  reportCard: { backgroundColor: PANEL, borderRadius: 18, padding: 15, marginBottom: 14 },
  reportStats: { flexDirection: 'row-reverse', justifyContent: 'space-around', alignItems: 'center' },
  reportInsight: { color: '#fff', textAlign: 'right', lineHeight: 24, fontSize: 16, writingDirection: 'rtl' },
  product: { backgroundColor: PANEL, borderRadius: 16, padding: 11, marginBottom: 10, flexDirection: 'row', gap: 12 },
  productImage: { width: 92, height: 92, borderRadius: 12, backgroundColor: '#262a34' },
  productInfo: { flex: 1, alignItems: 'flex-end' },
  productName: { color: '#fff', fontSize: 16, fontWeight: '900', textAlign: 'right' },
  price: { color: '#ff9b9e', fontWeight: '800', marginTop: 3 },
  productNotes: { color: MUTED, textAlign: 'right', marginTop: 4 },
  actions: { flexDirection: 'row', gap: 18, marginTop: 8 },
  action: { color: '#cbd0da', fontWeight: '800' },
  approved: { color: '#6ee7a1', fontWeight: '900' },
  delete: { color: '#ff777c', fontWeight: '800' },
  empty: { color: MUTED, textAlign: 'center', marginTop: 35 },
  nav: {
    height: 78,
    backgroundColor: '#171920',
    borderTopWidth: 1,
    borderTopColor: '#2b2f3b',
    flexDirection: 'row-reverse',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingBottom: 7,
  },
  navButton: { alignItems: 'center', paddingHorizontal: 18, paddingVertical: 7, borderRadius: 15 },
  navActive: { backgroundColor: '#382126' },
  navIcon: { fontSize: 20 },
  navLabel: { color: MUTED, fontSize: 12, marginTop: 3 },
  navLabelActive: { color: '#ffb0b2', fontWeight: '800' },
  previewFrame: {
    height: 330,
    backgroundColor: '#050608',
    borderRadius: 16,
    overflow: 'hidden',
    marginTop: 12,
    position: 'relative',
  },
  previewImage: { width: '100%', height: '100%' },
  cropGuide: { position: 'absolute', borderColor: '#ffd54a', borderWidth: 3, backgroundColor: 'rgba(255,213,74,0.08)' },
  crossH: { position: 'absolute', left: 0, right: 0, top: '50%', height: 1, backgroundColor: 'rgba(255,255,255,0.6)' },
  crossV: { position: 'absolute', top: 0, bottom: 0, left: '50%', width: 1, backgroundColor: 'rgba(255,255,255,0.6)' },
  coordinates: { color: '#ffd54a', textAlign: 'center', fontWeight: '800', marginVertical: 12 },
  coordGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 9, marginBottom: 12 },
  coordCell: { width: '48%' },
  coordLabel: { color: MUTED, textAlign: 'right', fontSize: 12, marginBottom: 4 },
  coordInput: { backgroundColor: '#242832', color: '#fff', borderRadius: 10, padding: 10, textAlign: 'center' },
  nudgeRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', marginBottom: 15 },
  nudge: { alignItems: 'center' },
  nudgeLabel: { color: MUTED, fontSize: 12, marginBottom: 5 },
  nudgeButtons: { flexDirection: 'row', gap: 5 },
  smallButton: { backgroundColor: '#303542', width: 35, height: 32, borderRadius: 9, justifyContent: 'center', alignItems: 'center' },
  smallButtonText: { color: '#fff', fontSize: 21 },
  emptyCrop: {
    height: 260,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#3a3f4e',
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 16,
  },
  dragHint: { position: 'absolute', left: 0, right: 0, top: '50%', alignItems: 'center' },
  dragHintText: {
    color: '#fff',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    fontWeight: '800',
  },
  zoomRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginTop: 10, marginBottom: 2 },
  resetZoom: { paddingHorizontal: 8, paddingVertical: 5 },
  watermarkCanvas: {
    height: 310,
    backgroundColor: '#050608',
    borderRadius: 16,
    overflow: 'hidden',
    marginVertical: 12,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  watermarkImage: { width: '100%', height: '100%' },
  watermarkBadge: {
    position: 'absolute',
    color: '#fff',
    fontSize: 20,
    fontWeight: '900',
    backgroundColor: 'rgba(16,18,23,0.65)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
});
