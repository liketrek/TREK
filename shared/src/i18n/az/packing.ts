import type { TranslationStrings } from '../types';

const packing: TranslationStrings = {
  'packing.actions': 'Əməliyyatlar',
  'packing.editDone': 'Hazır',
  'packing.personalEmptyHint':
    'Şəxsi siyahınız boşdur — paylaşılan elementləri siyahınıza köçürün və ya yenisini əlavə edin.',
  'packing.assignMembers': 'Üzvləri təyin et',
  'packing.categoryOptions': 'Siyahı seçimləri',
  'packing.editItem': 'Elementi redaktə et',
  'packing.itemName': 'Ad',
  'packing.packedCount': '{total} ədəddən {packed} yığılıb',
  'packing.packedMore': 'Bir ədəd çox yığ',
  'packing.packedLess': 'Bir ədəd az yığ',

  'packing.title': 'Baqaj siyahısı',
  'packing.empty': 'Baqaj siyahısı boşdur',
  'packing.import': 'İdxal et',
  'packing.importTitle': 'Baqaj siyahısını idxal et',
  'packing.importHint':
    'Hər sətirdə bir element. Format: Kateqoriya, Ad, qramla çəki (istəyə bağlı), Çanta (istəyə bağlı), checked/unchecked (istəyə bağlı)',
  'packing.importPlaceholder':
    'Gigiyena, Diş fırçası\nGeyim, Köynəklər, 200\nSənədlər, Pasport, , Əl yükü\nElektronika, Şarj cihazı, 50, Çamadan, checked',
  'packing.importCsv': 'CSV/TXT/MD yüklə',
  'packing.export': 'İxrac et',
  'packing.exportPrint': 'Çap et və ya PDF kimi saxla',
  'packing.exportMarkdown': 'Markdown yoxlama siyahısı (.md)',
  'packing.exportCsv': 'İdxal üçün CSV (.csv)',
  'packing.printItems': 'Elementlər',
  'packing.printPacked': 'Yığılıb',
  'packing.importHintMarkdown':
    'Markdown siyahısı da işləyir: başlıq kateqoriyanı adlandırır, "- [ ]" və "- [x]" elementə çevrilir, adın önündəki "3x" isə miqdarı təyin edir.',
  'packing.importAction': '{count} elementi idxal et',
  'packing.importAction.one': '{count} elementi idxal et',
  'packing.importSuccess': '{count} element idxal edildi',
  'packing.importSuccess.one': '{count} element idxal edildi',
  'packing.importError': 'İdxal uğursuz oldu',
  'packing.importEmpty': 'İdxal ediləcək element yoxdur',

  'packing.progress': '{total} elementdən {packed} yığılıb ({percent}%)',
  'packing.clearChecked': 'İşarələnmiş {count} elementi sil',
  'packing.clearChecked.one': 'İşarələnmiş {count} elementi sil',
  'packing.clearCheckedShort': '{count} elementi sil',
  'packing.clearCheckedShort.one': '{count} elementi sil',

  'packing.allPacked': 'Hər şey yığılıb!',

  'packing.addPlaceholder': 'Yeni element əlavə et...',
  'packing.categoryPlaceholder': 'Siyahı...',
  'packing.filterAll': 'Hamısı',
  'packing.filterOpen': 'Hazır deyil',
  'packing.filterDone': 'Hazırdır',
  'packing.sortByName': 'A-dan Z-yə',

  'packing.emptyTitle': 'Baqaj siyahısı boşdur',
  'packing.emptyFiltered': 'Bu filtrə uyğun heç bir element yoxdur',

  'packing.menuRename': 'Adını dəyiş',
  'packing.menuCheckAll': 'Hamısını işarələ',
  'packing.menuUncheckAll': 'Bütün işarələri sil',
  'packing.menuDeleteCat': 'Siyahını sil',
  'packing.menuShareCat': 'Bütün siyahı üçün paylaşım',
  'packing.shareCat.hint': 'Bu siyahıdakı bütün elementləriniz seçdiyiniz səviyyəyə keçir.',
  'packing.shareCat.othersKept':
    'Başqalarının əlavə etdiyi elementlər olduğu kimi qalır. Onları yalnız özləri dəyişə bilər.',
  'packing.shareCat.noneOwn':
    'Bu siyahıdakı bütün elementləri başqası əlavə edib, ona görə paylaşımı yalnız o dəyişə bilər.',
  'packing.shareCat.pickPeople': 'Paylaşmaq üçün ən azı bir nəfər seçin.',
  'packing.shareCat.apply': 'Siyahıya tətbiq et',
  'packing.shareCat.done': '"{name}" üçün paylaşım dəyişdi',
  'packing.shareCat.doneOthersKept':
    '"{name}" üçün paylaşım dəyişdi. Başqalarının əlavə etdiyi elementlər olduğu kimi qaldı.',

  'packing.noMembers': 'Səyahət üzvü yoxdur',
  'packing.addItem': 'Element əlavə et',
  'packing.addItemPlaceholder': 'Elementin adı...',
  'packing.addCategory': 'Siyahı əlavə et',
  'packing.newCategoryPlaceholder': 'Siyahının adı (məs. Geyim)',

  'packing.applyTemplate': 'Şablonu tətbiq et',
  'packing.template': 'Şablon',
  'packing.templateApplied': 'Şablondan {count} element əlavə edildi',
  'packing.templateApplied.one': 'Şablondan {count} element əlavə edildi',
  'packing.templateError': 'Şablonu tətbiq etmək mümkün olmadı',
  'packing.saveAsTemplate': 'Şablon kimi yadda saxla',
  'packing.templateName': 'Şablonun adı',
  'packing.templateSaved': 'Baqaj siyahısı şablon kimi yadda saxlanıldı',

  'packing.bags': 'Çantalar',
  'packing.noBag': 'Təyin edilməyib',
  'packing.totalWeight': 'Ümumi çəki',
  'packing.packedWeight': 'Yığılıb',
  'packing.perPerson': 'Hər nəfərə',
  'packing.perPersonSharedHint': 'Bir neçə nəfərin daşıdığı çantadan bərabər bölünmüş payı daxildir',
  'packing.quantity': 'Say',
  'packing.bagName': 'Çantanın adı...',
  'packing.addBag': 'Çanta əlavə et',

  'packing.makePrivate': 'Şəxsi et',
  'packing.makePublic': 'Paylaşılan et',
  'packing.privateHint': 'Şəxsi — yalnız sizə görünür',
  'packing.viewCommon': 'Paylaşılan',
  'packing.viewPersonal': 'Mənim siyahım',
  'packing.tierCommonHint': 'Ümumi siyahıdadır və hər kəsə görünür',
  'packing.tierPersonal': 'Şəxsi',
  'packing.tierPersonalHint': 'Şəxsi — yalnız siz görə bilərsiniz',
  'packing.tierShared': 'Paylaşılıb:',
  'packing.noOneToShare': 'Bu səyahətdə hələ başqa üzv yoxdur',

  'packing.takenCareOf': '{name} cavabdehdir',
  'packing.sharedWithCount': '{count} nəfərlə paylaşılıb',
  'packing.sharedWithCount.one': '{count} nəfərlə paylaşılıb',
  'packing.broughtBy': '{name} gətirir',
  'packing.bringersTitle': 'Gətirənlər',
  'packing.cloneToMine': 'Mənim siyahıma köçür',

  'packing.confirm.clearChecked': 'İşarələnmiş {count} elementi silmək istədiyinizə əminsiniz?',
  'packing.confirm.clearChecked.one': 'İşarələnmiş {count} elementi silmək istədiyinizə əminsiniz?',
  'packing.confirm.deleteCat':
    '“{name}” siyahısını daxilindəki {count} elementlə birlikdə silmək istədiyinizə əminsiniz?',
  'packing.confirm.deleteCat.one':
    '“{name}” siyahısını daxilindəki {count} elementlə birlikdə silmək istədiyinizə əminsiniz?',

  'packing.defaultCategory': 'Digər',
  'packing.dragCategory': 'Kateqoriyanı yerini dəyişmək üçün sürüşdürün',
  'packing.toast.saveError': 'Yadda saxlamaq mümkün olmadı',
  'packing.toast.deleteError': 'Silmək mümkün olmadı',
  'packing.toast.renameError': 'Adını dəyişmək mümkün olmadı',
  'packing.toast.addError': 'Əlavə etmək mümkün olmadı',

  'packing.bagLimit': 'Çəki limiti',
  'packing.setBagLimit': 'Limit təyin et',
  'packing.hideDone': 'Yığılanları gizlət',
  'packing.showDone': 'Yığılanları göstər',
  'packing.detail.list': 'Siyahı',
  'packing.detail.bag': 'Çanta',
  'packing.detail.visibility': 'Görə bilənlər',
  'packing.visibility.me': 'Yalnız mən',
  'packing.visibility.some': 'Seçilənlər',
  'packing.bringersNobody': 'Hələ heç kim',
  'packing.quantityLess': 'Bir ədəd az',
  'packing.quantityMore': 'Bir ədəd çox',
};

export default packing;
