export type AppLang = 'pt-BR' | 'en-US' | 'es' | 'fr' | 'de' | 'it' | 'ru';

export interface LangOption {
  code: AppLang;
  flag: string;
  label: string;
  nativeName: string;
}

export const SUPPORTED_LANGS: LangOption[] = [
  { code: 'pt-BR', flag: '🇧🇷', label: 'Português (BR)', nativeName: 'Português (BR)' },
  { code: 'en-US', flag: '🇺🇸', label: 'English (US)', nativeName: 'English (US)' },
  { code: 'es', flag: '🇪🇸', label: 'Español', nativeName: 'Español' },
  { code: 'fr', flag: '🇫🇷', label: 'Français', nativeName: 'Français' },
  { code: 'de', flag: '🇩🇪', label: 'Deutsch', nativeName: 'Deutsch' },
  { code: 'it', flag: '🇮🇹', label: 'Italiano', nativeName: 'Italiano' },
  { code: 'ru', flag: '🇷🇺', label: 'Русский', nativeName: 'Русский' }
];

export const LANG_STORAGE_KEY = 'korepay_lang';

export function getSavedLang(): AppLang {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    if (raw && SUPPORTED_LANGS.some((l) => l.code === raw)) return raw as AppLang;
  } catch {}
  return 'pt-BR';
}

export function saveLangLocal(lang: AppLang) {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {}
}

type Dict = {
  verifiedAccount: string;
  availableBalance: string;
  deposit: string;
  withdraw: string;
  receive: string;
  pay: string;
  card: string;
  virtualCard: string;
  viewCard: string;
  active: string;
  transactionsTitle: string;
  filterAll: string;
  filterOut: string;
  filterIn: string;
  noTransactions: string;
  debited: string;
  personalData: string;
  securityBiometrics: string;
  kycRequired: string;
  comingSoon: string;
  language: string;
  appearance: string;
  dark: string;
  feesAndLimits: string;
  contactSupport: string;
  privacyPolicy: string;
  signOut: string;
  changePhoto: string;
  removePhoto: string;
  photoHint: string;
  back: string;
  homeTab: string;
  receiveTab: string;
  payTab: string;
  cardTab: string;
  saveChanges: string;
};

const TRANSLATIONS: Record<AppLang, Dict> = {
  'pt-BR': {
    verifiedAccount: 'Conta verificada',
    availableBalance: 'Saldo Disponível',
    deposit: 'Depositar',
    withdraw: 'Sacar',
    receive: 'Receber',
    pay: 'Pagar',
    card: 'Cartão',
    virtualCard: 'Cartão Virtual Visa',
    viewCard: 'Ver cartão',
    active: 'Ativo',
    transactionsTitle: 'Extrato de Transações',
    filterAll: 'Todas',
    filterOut: 'Saídas',
    filterIn: 'Entradas',
    noTransactions: 'Nenhuma transação encontrada.',
    debited: 'Debitado',
    personalData: 'Dados Pessoais',
    securityBiometrics: 'Biometria e Segurança',
    kycRequired: 'Requer KYC',
    comingSoon: 'Em breve',
    language: 'Idioma',
    appearance: 'Aparência',
    dark: 'Escuro',
    feesAndLimits: 'Taxas e Limites',
    contactSupport: 'Falar com o Suporte',
    privacyPolicy: 'Política de Privacidade',
    signOut: 'Sair da conta',
    changePhoto: 'Alterar foto',
    removePhoto: 'Remover foto',
    photoHint: 'JPG, PNG ou WebP até 4 MB',
    back: 'Voltar',
    homeTab: 'Início',
    receiveTab: 'Receber',
    payTab: 'Pagar',
    cardTab: 'Cartão',
    saveChanges: 'Salvar alterações'
  },
  'en-US': {
    verifiedAccount: 'Verified account',
    availableBalance: 'Available Balance',
    deposit: 'Deposit',
    withdraw: 'Withdraw',
    receive: 'Receive',
    pay: 'Send',
    card: 'Card',
    virtualCard: 'Virtual Visa Card',
    viewCard: 'View card',
    active: 'Active',
    transactionsTitle: 'Transaction History',
    filterAll: 'All',
    filterOut: 'Outgoing',
    filterIn: 'Incoming',
    noTransactions: 'No transactions found.',
    debited: 'Debited',
    personalData: 'Personal Details',
    securityBiometrics: 'Biometrics & Security',
    kycRequired: 'KYC required',
    comingSoon: 'Coming soon',
    language: 'Language',
    appearance: 'Appearance',
    dark: 'Dark',
    feesAndLimits: 'Fees & Limits',
    contactSupport: 'Contact Support',
    privacyPolicy: 'Privacy Policy',
    signOut: 'Sign out',
    changePhoto: 'Change photo',
    removePhoto: 'Remove photo',
    photoHint: 'JPG, PNG or WebP up to 4 MB',
    back: 'Back',
    homeTab: 'Home',
    receiveTab: 'Receive',
    payTab: 'Send',
    cardTab: 'Card',
    saveChanges: 'Save changes'
  },
  es: {
    verifiedAccount: 'Cuenta verificada',
    availableBalance: 'Saldo Disponible',
    deposit: 'Depositar',
    withdraw: 'Retirar',
    receive: 'Recibir',
    pay: 'Enviar',
    card: 'Tarjeta',
    virtualCard: 'Tarjeta Virtual Visa',
    viewCard: 'Ver tarjeta',
    active: 'Activa',
    transactionsTitle: 'Historial de Transacciones',
    filterAll: 'Todas',
    filterOut: 'Salidas',
    filterIn: 'Entradas',
    noTransactions: 'No se encontraron transacciones.',
    debited: 'Debitado',
    personalData: 'Datos Personales',
    securityBiometrics: 'Biometría y Seguridad',
    kycRequired: 'Requiere KYC',
    comingSoon: 'Próximamente',
    language: 'Idioma',
    appearance: 'Apariencia',
    dark: 'Oscuro',
    feesAndLimits: 'Tarifas y Límites',
    contactSupport: 'Contactar Soporte',
    privacyPolicy: 'Política de Privacidad',
    signOut: 'Cerrar sesión',
    changePhoto: 'Cambiar foto',
    removePhoto: 'Eliminar foto',
    photoHint: 'JPG, PNG o WebP hasta 4 MB',
    back: 'Volver',
    homeTab: 'Inicio',
    receiveTab: 'Recibir',
    payTab: 'Enviar',
    cardTab: 'Tarjeta',
    saveChanges: 'Guardar cambios'
  },
  fr: {
    verifiedAccount: 'Compte vérifié',
    availableBalance: 'Solde Disponible',
    deposit: 'Déposer',
    withdraw: 'Retirer',
    receive: 'Recevoir',
    pay: 'Envoyer',
    card: 'Carte',
    virtualCard: 'Carte Virtuelle Visa',
    viewCard: 'Voir la carte',
    active: 'Active',
    transactionsTitle: 'Historique des Transactions',
    filterAll: 'Toutes',
    filterOut: 'Sorties',
    filterIn: 'Entrées',
    noTransactions: 'Aucune transaction trouvée.',
    debited: 'Débité',
    personalData: 'Données Personnelles',
    securityBiometrics: 'Biométrie & Sécurité',
    kycRequired: 'KYC requis',
    comingSoon: 'Bientôt',
    language: 'Langue',
    appearance: 'Apparence',
    dark: 'Sombre',
    feesAndLimits: 'Frais et Limites',
    contactSupport: 'Contacter le Support',
    privacyPolicy: 'Politique de Confidentialité',
    signOut: 'Se déconnecter',
    changePhoto: 'Changer la photo',
    removePhoto: 'Supprimer la photo',
    photoHint: 'JPG, PNG ou WebP jusqu’à 4 Mo',
    back: 'Retour',
    homeTab: 'Accueil',
    receiveTab: 'Recevoir',
    payTab: 'Envoyer',
    cardTab: 'Carte',
    saveChanges: 'Enregistrer'
  },
  de: {
    verifiedAccount: 'Verifiziertes Konto',
    availableBalance: 'Verfügbares Guthaben',
    deposit: 'Einzahlen',
    withdraw: 'Auszahlen',
    receive: 'Empfangen',
    pay: 'Senden',
    card: 'Karte',
    virtualCard: 'Virtuelle Visa-Karte',
    viewCard: 'Karte ansehen',
    active: 'Aktiv',
    transactionsTitle: 'Transaktionsverlauf',
    filterAll: 'Alle',
    filterOut: 'Ausgänge',
    filterIn: 'Eingänge',
    noTransactions: 'Keine Transaktionen gefunden.',
    debited: 'Abgebucht',
    personalData: 'Persönliche Daten',
    securityBiometrics: 'Biometrie & Sicherheit',
    kycRequired: 'KYC erforderlich',
    comingSoon: 'Demnächst',
    language: 'Sprache',
    appearance: 'Erscheinungsbild',
    dark: 'Dunkel',
    feesAndLimits: 'Gebühren & Limits',
    contactSupport: 'Support kontaktieren',
    privacyPolicy: 'Datenschutzrichtlinie',
    signOut: 'Abmelden',
    changePhoto: 'Foto ändern',
    removePhoto: 'Foto entfernen',
    photoHint: 'JPG, PNG oder WebP bis 4 MB',
    back: 'Zurück',
    homeTab: 'Start',
    receiveTab: 'Empfangen',
    payTab: 'Senden',
    cardTab: 'Karte',
    saveChanges: 'Speichern'
  },
  it: {
    verifiedAccount: 'Account verificato',
    availableBalance: 'Saldo Disponibile',
    deposit: 'Deposita',
    withdraw: 'Preleva',
    receive: 'Ricevi',
    pay: 'Invia',
    card: 'Carta',
    virtualCard: 'Carta Virtuale Visa',
    viewCard: 'Vedi carta',
    active: 'Attiva',
    transactionsTitle: 'Storico Transazioni',
    filterAll: 'Tutte',
    filterOut: 'Uscite',
    filterIn: 'Entrate',
    noTransactions: 'Nessuna transazione trovata.',
    debited: 'Addebitato',
    personalData: 'Dati Personali',
    securityBiometrics: 'Biometria e Sicurezza',
    kycRequired: 'KYC richiesto',
    comingSoon: 'In arrivo',
    language: 'Lingua',
    appearance: 'Aspetto',
    dark: 'Scuro',
    feesAndLimits: 'Tariffe e Limiti',
    contactSupport: 'Contatta il Supporto',
    privacyPolicy: 'Informativa sulla Privacy',
    signOut: 'Esci',
    changePhoto: 'Cambia foto',
    removePhoto: 'Rimuovi foto',
    photoHint: 'JPG, PNG o WebP fino a 4 MB',
    back: 'Indietro',
    homeTab: 'Home',
    receiveTab: 'Ricevi',
    payTab: 'Invia',
    cardTab: 'Carta',
    saveChanges: 'Salva modifiche'
  },
  ru: {
    verifiedAccount: 'Аккаунт подтверждён',
    availableBalance: 'Доступный баланс',
    deposit: 'Пополнить',
    withdraw: 'Вывести',
    receive: 'Получить',
    pay: 'Отправить',
    card: 'Карта',
    virtualCard: 'Виртуальная карта Visa',
    viewCard: 'Открыть карту',
    active: 'Активна',
    transactionsTitle: 'История транзакций',
    filterAll: 'Все',
    filterOut: 'Списания',
    filterIn: 'Пополнения',
    noTransactions: 'Транзакции не найдены.',
    debited: 'Списано',
    personalData: 'Личные данные',
    securityBiometrics: 'Биометрия и безопасность',
    kycRequired: 'Требуется KYC',
    comingSoon: 'Скоро',
    language: 'Язык',
    appearance: 'Тема',
    dark: 'Тёмная',
    feesAndLimits: 'Комиссии и лимиты',
    contactSupport: 'Служба поддержки',
    privacyPolicy: 'Политика конфиденциальности',
    signOut: 'Выйти',
    changePhoto: 'Изменить фото',
    removePhoto: 'Удалить фото',
    photoHint: 'JPG, PNG или WebP до 4 МБ',
    back: 'Назад',
    homeTab: 'Главная',
    receiveTab: 'Получить',
    payTab: 'Отправить',
    cardTab: 'Карта',
    saveChanges: 'Сохранить'
  }
};

export function t(lang: AppLang): Dict {
  return TRANSLATIONS[lang] || TRANSLATIONS['pt-BR'];
}

export function getLangOption(lang: AppLang): LangOption {
  return SUPPORTED_LANGS.find((l) => l.code === lang) || SUPPORTED_LANGS[0];
}
