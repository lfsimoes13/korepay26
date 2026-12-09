import type { AppLang } from './i18n';

type LangCode = Exclude<AppLang, 'pt-BR'>;
type TranslationEntry = Record<LangCode, string>;

/**
 * Comprehensive 7-language dictionary (pt-BR canonical key -> en-US, es, fr, de, it, ru).
 * Covers every client screen: Dashboard, ProfileDrawer, Deposit, Withdraw, Card, KYC,
 * Onboarding, InviteGate, QR Scanner, Biometrics, Receipts, and Transaction statuses.
 */
const EXACT_PHRASES: Record<string, TranslationEntry> = {
  // Navigation & Home
  'Início': { 'en-US': 'Home', es: 'Inicio', fr: 'Accueil', de: 'Start', it: 'Home', ru: 'Главная' },
  'Receber': { 'en-US': 'Receive', es: 'Recibir', fr: 'Recevoir', de: 'Empfangen', it: 'Ricevi', ru: 'Получить' },
  'Pagar': { 'en-US': 'Send', es: 'Enviar', fr: 'Envoyer', de: 'Senden', it: 'Invia', ru: 'Отправить' },
  'Cartão': { 'en-US': 'Card', es: 'Tarjeta', fr: 'Carte', de: 'Karte', it: 'Carta', ru: 'Карта' },
  'Depositar': { 'en-US': 'Deposit', es: 'Depositar', fr: 'Déposer', de: 'Einzahlen', it: 'Deposita', ru: 'Пополнить' },
  'Sacar': { 'en-US': 'Withdraw', es: 'Retirar', fr: 'Retirer', de: 'Abheben', it: 'Preleva', ru: 'Вывести' },
  'Saldo Disponível': { 'en-US': 'Available Balance', es: 'Saldo Disponible', fr: 'Solde Disponible', de: 'Verfügbares Guthaben', it: 'Saldo Disponibile', ru: 'Доступный баланс' },
  'Saldo disponível': { 'en-US': 'Available balance', es: 'Saldo disponible', fr: 'Solde disponible', de: 'Verfügbares Guthaben', it: 'Saldo disponibile', ru: 'Доступный баланс' },
  'Conta verificada': { 'en-US': 'Verified account', es: 'Cuenta verificada', fr: 'Compte vérifié', de: 'Verifiziertes Konto', it: 'Account verificato', ru: 'Аккаунт подтверждён' },
  'Ver cartão': { 'en-US': 'View card', es: 'Ver tarjeta', fr: 'Voir la carte', de: 'Karte ansehen', it: 'Vedi carta', ru: 'Открыть карту' },
  'Ver Cartão Visa': { 'en-US': 'View Visa Card', es: 'Ver Tarjeta Visa', fr: 'Voir la Carte Visa', de: 'Visa-Karte ansehen', it: 'Vedi Carta Visa', ru: 'Открыть карту Visa' },
  'Cartão Virtual Visa': { 'en-US': 'Virtual Visa Card', es: 'Tarjeta Virtual Visa', fr: 'Carte Virtuelle Visa', de: 'Virtuelle Visa-Karte', it: 'Carta Virtuale Visa', ru: 'Виртуальная карта Visa' },
  'Cartão Visa Virtual': { 'en-US': 'Virtual Visa Card', es: 'Tarjeta Visa Virtual', fr: 'Carte Visa Virtuelle', de: 'Virtuelle Visa-Karte', it: 'Carta Visa Virtuale', ru: 'Виртуальная карта Visa' },
  'Cartão Corporativo Visa KorePay': { 'en-US': 'KorePay Visa Card', es: 'Tarjeta Visa KorePay', fr: 'Carte Visa KorePay', de: 'KorePay Visa-Karte', it: 'Carta Visa KorePay', ru: 'Карта Visa KorePay' },
  'Cartão Virtual Corporativo': { 'en-US': 'Virtual Visa Card', es: 'Tarjeta Virtual Visa', fr: 'Carte Virtuelle Visa', de: 'Virtuelle Visa-Karte', it: 'Carta Virtuale Visa', ru: 'Виртуальная карта Visa' },
  'Débito internacional em USDT': { 'en-US': 'International USDT card', es: 'Tarjeta internacional en USDT', fr: 'Carte internationale en USDT', de: 'Internationale USDT-Karte', it: 'Carta internazionale in USDT', ru: 'Международная карта в USDT' },
  'Extrato de Transações': { 'en-US': 'Transaction History', es: 'Historial de Transacciones', fr: 'Historique des Transactions', de: 'Transaktionsverlauf', it: 'Cronologia Transazioni', ru: 'История транзакций' },
  'Extrato': { 'en-US': 'Statement', es: 'Extracto', fr: 'Relevé', de: 'Kontoauszug', it: 'Estratto', ru: 'Выписка' },
  'Todas': { 'en-US': 'All', es: 'Todas', fr: 'Toutes', de: 'Alle', it: 'Tutte', ru: 'Все' },
  'Saídas': { 'en-US': 'Outgoing', es: 'Salidas', fr: 'Sorties', de: 'Ausgänge', it: 'Uscite', ru: 'Расходы' },
  'Entradas': { 'en-US': 'Incoming', es: 'Entradas', fr: 'Entrées', de: 'Eingänge', it: 'Entrate', ru: 'Поступления' },
  'Nenhuma transação encontrada.': { 'en-US': 'No transactions found.', es: 'No se encontraron transacciones.', fr: 'Aucune transaction trouvée.', de: 'Keine Transaktionen gefunden.', it: 'Nessuna transazione trovata.', ru: 'Транзакции не найдены.' },
  'Debitado': { 'en-US': 'Debited', es: 'Debitado', fr: 'Débité', de: 'Abgebucht', it: 'Addebitato', ru: 'Списано' },
  'Creditado': { 'en-US': 'Credited', es: 'Acreditado', fr: 'Crédité', de: 'Gutgeschrieben', it: 'Accreditato', ru: 'Зачислено' },
  'Ativo': { 'en-US': 'Active', es: 'Activa', fr: 'Active', de: 'Aktiv', it: 'Attiva', ru: 'Активна' },
  'Pausado': { 'en-US': 'Paused', es: 'Pausada', fr: 'En pause', de: 'Pausiert', it: 'In pausa', ru: 'На паузе' },
  'Bloqueado': { 'en-US': 'Locked', es: 'Bloqueada', fr: 'Bloquée', de: 'Gesperrt', it: 'Bloccata', ru: 'Заблокирована' },
  'Pendente': { 'en-US': 'Pending', es: 'Pendiente', fr: 'En attente', de: 'Ausstehend', it: 'In sospeso', ru: 'В ожидании' },
  'Em análise': { 'en-US': 'In review', es: 'En revisión', fr: 'En cours d’examen', de: 'In Prüfung', it: 'In revisione', ru: 'На проверке' },
  'Aprovada': { 'en-US': 'Approved', es: 'Aprobada', fr: 'Approuvée', de: 'Genehmigt', it: 'Approvata', ru: 'Одобрено' },
  'Concluído': { 'en-US': 'Completed', es: 'Completado', fr: 'Terminé', de: 'Abgeschlossen', it: 'Completato', ru: 'Выполнено' },
  'Concluído ✓': { 'en-US': 'Completed ✓', es: 'Completado ✓', fr: 'Terminé ✓', de: 'Abgeschlossen ✓', it: 'Completato ✓', ru: 'Выполнено ✓' },
  'Recusada': { 'en-US': 'Declined', es: 'Rechazada', fr: 'Refusée', de: 'Abgelehnt', it: 'Rifiutata', ru: 'Отклонено' },
  'Revertida': { 'en-US': 'Reversed', es: 'Revertida', fr: 'Annulée', de: 'Storniert', it: 'Stornata', ru: 'Отменено' },
  'Aguardando': { 'en-US': 'Waiting', es: 'Esperando', fr: 'En attente', de: 'Wartend', it: 'In attesa', ru: 'Ожидание' },
  'Voltar': { 'en-US': 'Back', es: 'Volver', fr: 'Retour', de: 'Zurück', it: 'Indietro', ru: 'Назад' },
  'Fechar': { 'en-US': 'Close', es: 'Cerrar', fr: 'Fermer', de: 'Schließen', it: 'Chiudi', ru: 'Закрыть' },
  'Sair': { 'en-US': 'Sign out', es: 'Salir', fr: 'Déconnexion', de: 'Abmelden', it: 'Esci', ru: 'Выйти' },
  'Sair da conta': { 'en-US': 'Sign out', es: 'Cerrar sesión', fr: 'Se déconnecter', de: 'Abmelden', it: 'Esci dall’account', ru: 'Выйти из аккаунта' },
  'Salvar': { 'en-US': 'Save', es: 'Guardar', fr: 'Enregistrer', de: 'Speichern', it: 'Salva', ru: 'Сохранить' },
  'Salvar alterações': { 'en-US': 'Save changes', es: 'Guardar cambios', fr: 'Enregistrer', de: 'Änderungen speichern', it: 'Salva modifiche', ru: 'Сохранить изменения' },
  'Cancelar': { 'en-US': 'Cancel', es: 'Cancelar', fr: 'Annuler', de: 'Abbrechen', it: 'Annulla', ru: 'Отмена' },
  'Continuar': { 'en-US': 'Continue', es: 'Continuar', fr: 'Continuer', de: 'Weiter', it: 'Continua', ru: 'Продолжить' },
  'Confirmar': { 'en-US': 'Confirm', es: 'Confirmar', fr: 'Confirmer', de: 'Bestätigen', it: 'Conferma', ru: 'Подтвердить' },
  'Copiar': { 'en-US': 'Copy', es: 'Copiar', fr: 'Copier', de: 'Kopieren', it: 'Copia', ru: 'Копировать' },
  'Copiado': { 'en-US': 'Copied', es: 'Copiado', fr: 'Copié', de: 'Kopiert', it: 'Copiato', ru: 'Скопировано' },
  'Copiado!': { 'en-US': 'Copied!', es: '¡Copiado!', fr: 'Copié !', de: 'Kopiert!', it: 'Copiato!', ru: 'Скопировано!' },
  'Copiar @': { 'en-US': 'Copy @', es: 'Copiar @', fr: 'Copier @', de: '@ kopieren', it: 'Copia @', ru: 'Копировать @' },
  'Copiar endereço': { 'en-US': 'Copy address', es: 'Copiar dirección', fr: 'Copier l’adresse', de: 'Adresse kopieren', it: 'Copia indirizzo', ru: 'Копировать адрес' },
  'Enviar ›': { 'en-US': 'Send ›', es: 'Enviar ›', fr: 'Envoyer ›', de: 'Senden ›', it: 'Invia ›', ru: 'Отправить ›' },
  'Máx': { 'en-US': 'Max', es: 'Máx', fr: 'Max', de: 'Max', it: 'Max', ru: 'Макс' },
  'Grátis': { 'en-US': 'Free', es: 'Gratis', fr: 'Gratuit', de: 'Kostenlos', it: 'Gratis', ru: 'Бесплатно' },
  'Grátis ($0.00)': { 'en-US': 'Free ($0.00)', es: 'Gratis ($0.00)', fr: 'Gratuit ($0.00)', de: 'Kostenlos ($0.00)', it: 'Gratis ($0.00)', ru: 'Бесплатно ($0.00)' },
  'taxa zero': { 'en-US': 'zero fee', es: 'sin comisión', fr: 'zéro frais', de: 'keine Gebühr', it: 'zero commissioni', ru: 'без комиссии' },
  '✓ Confirmado': { 'en-US': '✓ Confirmed', es: '✓ Confirmado', fr: '✓ Confirmé', de: '✓ Bestätigt', it: '✓ Confermato', ru: '✓ Подтверждено' },

  // Profile & Settings
  'Dados Pessoais': { 'en-US': 'Personal Data', es: 'Datos Personales', fr: 'Données Personnelles', de: 'Persönliche Daten', it: 'Dati Personali', ru: 'Личные данные' },
  'Biometria e Segurança': { 'en-US': 'Biometrics & Security', es: 'Biometría y Seguridad', fr: 'Biométrie et Sécurité', de: 'Biometrie & Sicherheit', it: 'Biometria e Sicurezza', ru: 'Биометрия и безопасность' },
  'Idioma': { 'en-US': 'Language', es: 'Idioma', fr: 'Langue', de: 'Sprache', it: 'Lingua', ru: 'Язык' },
  'Aparência': { 'en-US': 'Appearance', es: 'Apariencia', fr: 'Apparence', de: 'Erscheinungsbild', it: 'Aspetto', ru: 'Оформление' },
  'Escuro': { 'en-US': 'Dark', es: 'Oscuro', fr: 'Sombre', de: 'Dunkel', it: 'Scuro', ru: 'Тёмная' },
  'Taxas e Limites': { 'en-US': 'Fees & Limits', es: 'Tarifas y Límites', fr: 'Frais et Limites', de: 'Gebühren & Limits', it: 'Commissioni e Limiti', ru: 'Комиссии и лимиты' },
  'Falar com o Suporte': { 'en-US': 'Contact Support', es: 'Contactar Soporte', fr: 'Contacter le Support', de: 'Support kontaktieren', it: 'Contatta il Supporto', ru: 'Связаться с поддержкой' },
  'Política de Privacidade': { 'en-US': 'Privacy Policy', es: 'Política de Privacidad', fr: 'Politique de Confidentialité', de: 'Datenschutzrichtlinie', it: 'Informativa sulla Privacy', ru: 'Политика конфиденциальности' },
  'Alterar foto': { 'en-US': 'Change photo', es: 'Cambiar foto', fr: 'Changer la photo', de: 'Foto ändern', it: 'Cambia foto', ru: 'Изменить фото' },
  'Remover foto': { 'en-US': 'Remove photo', es: 'Eliminar foto', fr: 'Supprimer la photo', de: 'Foto entfernen', it: 'Rimuovi foto', ru: 'Удалить фото' },
  'JPG, PNG ou WebP até 4 MB': { 'en-US': 'JPG, PNG or WebP up to 4 MB', es: 'JPG, PNG o WebP hasta 4 MB', fr: 'JPG, PNG ou WebP jusqu’à 4 Mo', de: 'JPG, PNG oder WebP bis 4 MB', it: 'JPG, PNG o WebP fino a 4 MB', ru: 'JPG, PNG или WebP до 4 МБ' },
  'Requer KYC': { 'en-US': 'Requires KYC', es: 'Requiere KYC', fr: 'KYC requis', de: 'KYC erforderlich', it: 'Richiede KYC', ru: 'Требуется KYC' },
  'Em breve': { 'en-US': 'Coming soon', es: 'Próximamente', fr: 'Bientôt', de: 'Demnächst', it: 'Prossimamente', ru: 'Скоро' },
  'Abrir menu da conta': { 'en-US': 'Open account menu', es: 'Abrir menú de la cuenta', fr: 'Ouvrir le menu du compte', de: 'Kontomenü öffnen', it: 'Apri menu account', ru: 'Открыть меню аккаунта' },
  'Alternar moeda de visualização (USD / BRL)': { 'en-US': 'Toggle display currency (USD / BRL)', es: 'Cambiar moneda de visualización (USD / BRL)', fr: 'Changer la devise d’affichage (USD / BRL)', de: 'Anzeigewährung wechseln (USD / BRL)', it: 'Cambia valuta visualizzata (USD / BRL)', ru: 'Переключить валюту (USD / BRL)' },
  '⚙️ Configurações': { 'en-US': '⚙️ Settings', es: '⚙️ Configuración', fr: '⚙️ Paramètres', de: '⚙️ Einstellungen', it: '⚙️ Impostazioni', ru: '⚙️ Настройки' },
  'CONTA': { 'en-US': 'ACCOUNT', es: 'CUENTA', fr: 'COMPTE', de: 'KONTO', it: 'ACCOUNT', ru: 'АККАУНТ' },
  'PREFERÊNCIAS': { 'en-US': 'PREFERENCES', es: 'PREFERENCIAS', fr: 'PRÉFÉRENCES', de: 'EINSTELLUNGEN', it: 'PREFERENZE', ru: 'НАСТРОЙКИ' },
  'AJUDA E LEGAL': { 'en-US': 'HELP & LEGAL', es: 'AYUDA Y LEGAL', fr: 'AIDE ET LÉGAL', de: 'HILFE & RECHTLICHES', it: 'AIUTO E LEGALE', ru: 'ПОМОЩЬ И ПРАВО' },
  'Nome completo': { 'en-US': 'Full name', es: 'Nombre completo', fr: 'Nom complet', de: 'Vollständiger Name', it: 'Nome completo', ru: 'Полное имя' },
  'Nome e sobrenome': { 'en-US': 'First and last name', es: 'Nombre y apellido', fr: 'Prénom et nom', de: 'Vor- und Nachname', it: 'Nome e cognome', ru: 'Имя и фамилия' },
  'Seu Nome Completo': { 'en-US': 'Your Full Name', es: 'Tu Nombre Completo', fr: 'Votre Nom Complet', de: 'Ihr vollständiger Name', it: 'Il tuo Nome Completo', ru: 'Ваше полное имя' },
  'Endereço de E-mail Pessoal': { 'en-US': 'Personal Email Address', es: 'Correo Electrónico Personal', fr: 'Adresse E-mail Personnelle', de: 'Persönliche E-Mail-Adresse', it: 'Indirizzo E-mail Personale', ru: 'Личный адрес эл. почты' },
  'E-mail': { 'en-US': 'Email', es: 'Correo', fr: 'E-mail', de: 'E-Mail', it: 'E-mail', ru: 'Эл. почта' },
  'Telefone': { 'en-US': 'Phone', es: 'Teléfono', fr: 'Téléphone', de: 'Telefon', it: 'Telefono', ru: 'Телефон' },
  'Telefone Celular / WhatsApp (Com DDD)': { 'en-US': 'Mobile Phone / WhatsApp', es: 'Teléfono Móvil / WhatsApp', fr: 'Téléphone Mobile / WhatsApp', de: 'Mobiltelefon / WhatsApp', it: 'Cellulare / WhatsApp', ru: 'Мобильный телефон / WhatsApp' },
  'Código do país (DDI)': { 'en-US': 'Country code', es: 'Código de país', fr: 'Indicatif pays', de: 'Ländervorwahl', it: 'Prefisso internazionale', ru: 'Код страны' },
  'Username (@)': { 'en-US': 'Username (@)', es: 'Usuario (@)', fr: 'Nom d’utilisateur (@)', de: 'Benutzername (@)', it: 'Nome utente (@)', ru: 'Имя пользователя (@)' },
  'Minha tag KorePay': { 'en-US': 'My KorePay tag', es: 'Mi tag KorePay', fr: 'Mon tag KorePay', de: 'Mein KorePay-Tag', it: 'Il mio tag KorePay', ru: 'Мой тег KorePay' },
  'Suporte 24/7 via Telegram': { 'en-US': '24/7 Support on Telegram', es: 'Soporte 24/7 por Telegram', fr: 'Support 24/7 sur Telegram', de: '24/7 Support auf Telegram', it: 'Supporto 24/7 su Telegram', ru: 'Поддержка 24/7 в Telegram' },
  'Abrir atendimento no Telegram': { 'en-US': 'Open Telegram support', es: 'Abrir soporte en Telegram', fr: 'Ouvrir le support Telegram', de: 'Telegram-Support öffnen', it: 'Apri supporto Telegram', ru: 'Открыть поддержку в Telegram' },
  'Atendimento exclusivo via Telegram': { 'en-US': 'Exclusive support via Telegram', es: 'Atención exclusiva por Telegram', fr: 'Support exclusif via Telegram', de: 'Exklusiver Support über Telegram', it: 'Supporto esclusivo via Telegram', ru: 'Поддержка только через Telegram' },

  // Biometrics & Security
  'Touch ID / Face ID': { 'en-US': 'Touch ID / Face ID', es: 'Touch ID / Face ID', fr: 'Touch ID / Face ID', de: 'Touch ID / Face ID', it: 'Touch ID / Face ID', ru: 'Touch ID / Face ID' },
  'PIN de Segurança (6 dígitos)': { 'en-US': 'Security PIN (6 digits)', es: 'PIN de Seguridad (6 dígitos)', fr: 'Code PIN de Sécurité (6 chiffres)', de: 'Sicherheits-PIN (6 Ziffern)', it: 'PIN di Sicurezza (6 cifre)', ru: 'ПИН-код безопасности (6 цифр)' },
  'PIN de 6 dígitos': { 'en-US': '6-digit PIN', es: 'PIN de 6 dígitos', fr: 'PIN à 6 chiffres', de: '6-stellige PIN', it: 'PIN a 6 cifre', ru: '6-значный ПИН' },
  'Configurado ✓': { 'en-US': 'Configured ✓', es: 'Configurado ✓', fr: 'Configuré ✓', de: 'Eingerichtet ✓', it: 'Configurato ✓', ru: 'Настроен ✓' },
  'Trocar PIN': { 'en-US': 'Change PIN', es: 'Cambiar PIN', fr: 'Changer le PIN', de: 'PIN ändern', it: 'Cambia PIN', ru: 'Сменить ПИН' },
  'Definir PIN': { 'en-US': 'Set PIN', es: 'Definir PIN', fr: 'Définir le PIN', de: 'PIN festlegen', it: 'Imposta PIN', ru: 'Задать ПИН' },
  'Ao Abrir o App': { 'en-US': 'On App Open', es: 'Al Abrir la App', fr: 'À l’Ouverture', de: 'Beim Öffnen', it: 'All’Apertura', ru: 'При открытии' },
  'Sempre pedir biometria ou PIN ao entrar': { 'en-US': 'Always ask for biometrics or PIN on entry', es: 'Pedir siempre biometría o PIN al entrar', fr: 'Toujours demander biométrie ou PIN', de: 'Beim Öffnen immer Biometrie oder PIN', it: 'Chiedi sempre biometria o PIN all’avvio', ru: 'Всегда запрашивать биометрию или ПИН' },
  'Saques e Transferências': { 'en-US': 'Withdrawals & Transfers', es: 'Retiros y Transferencias', fr: 'Retraits et Virements', de: 'Auszahlungen & Überweisungen', it: 'Prelievi e Trasferimenti', ru: 'Выводы и переводы' },
  'Sempre pedir biometria ou PIN antes de enviar': { 'en-US': 'Always ask for biometrics or PIN before sending', es: 'Pedir siempre biometría o PIN antes de enviar', fr: 'Toujours demander biométrie ou PIN avant d’envoyer', de: 'Vor dem Senden immer Biometrie oder PIN', it: 'Chiedi sempre biometria o PIN prima di inviare', ru: 'Всегда запрашивать биометрию или ПИН перед отправкой' },
  'Ver Dados do Cartão': { 'en-US': 'View Card Details', es: 'Ver Datos de la Tarjeta', fr: 'Voir les Données de la Carte', de: 'Kartendaten ansehen', it: 'Vedi Dati Carta', ru: 'Просмотр данных карты' },
  'Proteger número completo e CVV': { 'en-US': 'Protect full card number and CVV', es: 'Proteger número completo y CVV', fr: 'Protéger le numéro complet et le CVV', de: 'Kartennummer und CVV schützen', it: 'Proteggi numero completo e CVV', ru: 'Защитить номер карты и CVV' },
  'Bloqueio por Horário': { 'en-US': 'Quiet Hours Lock', es: 'Bloqueo por Horario', fr: 'Blocage Horaire', de: 'Zeitfenster-Sperre', it: 'Blocco Orario', ru: 'Блокировка по времени' },
  'Impede saques/envios no horário definido': { 'en-US': 'Blocks withdrawals/transfers during set hours', es: 'Impide retiros/envíos en el horario definido', fr: 'Bloque les retraits/envois pendant ces heures', de: 'Sperrt Auszahlungen im festgelegten Zeitraum', it: 'Blocca prelievi/invii nella fascia oraria', ru: 'Блокирует переводы в заданные часы' },
  'Bloquear das': { 'en-US': 'Lock from', es: 'Bloquear desde', fr: 'Bloquer de', de: 'Sperren von', it: 'Blocca dalle', ru: 'Блокировать с' },
  'Até às': { 'en-US': 'Until', es: 'Hasta las', fr: 'Jusqu’à', de: 'Bis', it: 'Fino alle', ru: 'До' },
  'Ocultar Saldo ao Abrir': { 'en-US': 'Hide Balance on Open', es: 'Ocultar Saldo al Abrir', fr: 'Masquer le Solde', de: 'Guthaben ausblenden', it: 'Nascondi Saldo all’Avvio', ru: 'Скрывать баланс' },
  'Inicia o app com saldo mascarado (••••)': { 'en-US': 'Starts the app with masked balance (••••)', es: 'Inicia la app con saldo oculto (••••)', fr: 'Démarre avec le solde masqué (••••)', de: 'Startet die App mit verdecktem Guthaben (••••)', it: 'Avvia l’app con saldo nascosto (••••)', ru: 'Запуск с скрытым балансом (••••)' },
  'Congelar Saques': { 'en-US': 'Freeze Withdrawals', es: 'Congelar Retiros', fr: 'Geler les Retraits', de: 'Auszahlungen einfrieren', it: 'Congela Prelievi', ru: 'Заморозить выводы' },
  'Bloqueia 100% de saques e envios imediatamente': { 'en-US': 'Blocks 100% of withdrawals and transfers immediately', es: 'Bloquea 100% de retiros y envíos de inmediato', fr: 'Bloque 100 % des retraits et envois immédiatement', de: 'Sperrt sofort 100 % aller Auszahlungen', it: 'Blocca immediatamente il 100% dei prelievi', ru: 'Мгновенно блокирует 100% выводов и переводов' },
  'Aguardando biometria...': { 'en-US': 'Waiting for biometrics...', es: 'Esperando biometría...', fr: 'En attente de biométrie...', de: 'Warte auf Biometrie...', it: 'In attesa di biometria...', ru: 'Ожидание биометрии...' },
  'Tentar biometria novamente': { 'en-US': 'Try biometrics again', es: 'Reintentar biometría', fr: 'Réessayer la biométrie', de: 'Biometrie erneut versuchen', it: 'Riprova biometria', ru: 'Повторить биометрию' },
  'Usar PIN de 6 dígitos': { 'en-US': 'Use 6-digit PIN', es: 'Usar PIN de 6 dígitos', fr: 'Utiliser le PIN à 6 chiffres', de: '6-stellige PIN verwenden', it: 'Usa PIN a 6 cifre', ru: 'Использовать 6-значный ПИН' },
  'Desbloquear conta': { 'en-US': 'Unlock account', es: 'Desbloquear cuenta', fr: 'Déverrouiller le compte', de: 'Konto entsperren', it: 'Sblocca account', ru: 'Разблокировать аккаунт' },
  'Dispositivo Confiável': { 'en-US': 'Trusted Device', es: 'Dispositivo de Confianza', fr: 'Appareil de Confiance', de: 'Vertrauenswürdiges Gerät', it: 'Dispositivo Attendibile', ru: 'Доверенное устройство' },
  'Dispositivo confiável': { 'en-US': 'Trusted device', es: 'Dispositivo de confianza', fr: 'Appareil de confiance', de: 'Vertrauenswürdiges Gerät', it: 'Dispositivo attendibile', ru: 'Доверенное устройство' },
  'Dispositivo confiável registrado com sucesso!': { 'en-US': 'Trusted device registered successfully!', es: '¡Dispositivo de confianza registrado!', fr: 'Appareil de confiance enregistré !', de: 'Vertrauenswürdiges Gerät registriert!', it: 'Dispositivo attendibile registrato!', ru: 'Доверенное устройство зарегистрировано!' },
  'Autenticação biométrica cancelada.': { 'en-US': 'Biometric authentication cancelled.', es: 'Autenticación biométrica cancelada.', fr: 'Authentification biométrique annulée.', de: 'Biometrische Authentifizierung abgebrochen.', it: 'Autenticazione biometrica annullata.', ru: 'Биометрическая проверка отменена.' },
  'Confirmação por biometria ou PIN obrigatória para concluir o envio.': { 'en-US': 'Biometrics or PIN confirmation required to complete transfer.', es: 'Se requiere biometría o PIN para completar el envío.', fr: 'Biométrie ou PIN requis pour valider l’envoi.', de: 'Biometrie oder PIN erforderlich zum Senden.', it: 'Biometria o PIN richiesti per completare l’invio.', ru: 'Для отправки требуется биометрия или ПИН.' },
  'Confirme sua biometria ou PIN para ver os dados do cartão.': { 'en-US': 'Confirm your biometrics or PIN to view card details.', es: 'Confirma tu biometría o PIN para ver los datos de la tarjeta.', fr: 'Confirmez votre biométrie ou PIN pour voir la carte.', de: 'Bestätigen Sie Biometrie oder PIN für Kartendaten.', it: 'Conferma biometria o PIN per vedere i dati carta.', ru: 'Подтвердите биометрию или ПИН для просмотра карты.' },

  // Deposit & Receive
  'Como receber de outro usuário KorePay:': { 'en-US': 'How to receive from another KorePay user:', es: 'Cómo recibir de otro usuario KorePay:', fr: 'Comment recevoir d’un utilisateur KorePay :', de: 'So empfangen Sie von einem KorePay-Nutzer:', it: 'Come ricevere da un altro utente KorePay:', ru: 'Как получить от другого пользователя KorePay:' },
  'Envie apenas USDT nesta rede para este endereço.': { 'en-US': 'Send only USDT on this network to this address.', es: 'Envía solo USDT en esta red a esta dirección.', fr: 'Envoyez uniquement des USDT sur ce réseau à cette adresse.', de: 'Senden Sie nur USDT in diesem Netzwerk an diese Adresse.', it: 'Invia solo USDT su questa rete a questo indirizzo.', ru: 'Отправляйте только USDT в этой сети на этот адрес.' },
  'Carregando endereço...': { 'en-US': 'Loading address...', es: 'Cargando dirección...', fr: 'Chargement de l’adresse...', de: 'Adresse wird geladen...', it: 'Caricamento indirizzo...', ru: 'Загрузка адреса...' },
  'Recomendado · Crédito automático': { 'en-US': 'Recommended · Auto-credit', es: 'Recomendado · Crédito automático', fr: 'Recommandé · Crédit automatique', de: 'Empfohlen · Automatische Gutschrift', it: 'Consigliato · Accredito automatico', ru: 'Рекомендуется · Автозачисление' },
  'Confirmação ultrarrápida': { 'en-US': 'Ultra-fast confirmation', es: 'Confirmación ultrarrápida', fr: 'Confirmation ultra-rapide', de: 'Ultraschnelle Bestätigung', it: 'Conferma ultrarapida', ru: 'Сверхбыстрое подтверждение' },
  'Depósito confirmado': { 'en-US': 'Deposit confirmed', es: 'Depósito confirmado', fr: 'Dépôt confirmé', de: 'Einzahlung bestätigt', it: 'Deposito confermato', ru: 'Пополнение подтверждено' },
  'Fechar QR Code': { 'en-US': 'Close QR Code', es: 'Cerrar código QR', fr: 'Fermer le QR Code', de: 'QR-Code schließen', it: 'Chiudi codice QR', ru: 'Закрыть QR-код' },
  'Escanear QR Code com a câmera': { 'en-US': 'Scan QR Code with camera', es: 'Escanear código QR con cámara', fr: 'Scanner le QR Code', de: 'QR-Code mit Kamera scannen', it: 'Scansiona QR Code con fotocamera', ru: 'Сканировать QR-код камерой' },
  'ou mostre seu QR Code.': { 'en-US': 'or show your QR Code.', es: 'o muestra tu código QR.', fr: 'ou montrez votre QR Code.', de: 'oder zeigen Sie Ihren QR-Code.', it: 'o mostra il tuo codice QR.', ru: 'или покажите свой QR-код.' },

  // Withdraw & Send
  'Usuário KorePay': { 'en-US': 'KorePay User', es: 'Usuario KorePay', fr: 'Utilisateur KorePay', de: 'KorePay-Nutzer', it: 'Utente KorePay', ru: 'Пользователь KorePay' },
  'Wallet Externa': { 'en-US': 'External Wallet', es: 'Billetera Externa', fr: 'Portefeuille Externe', de: 'Externe Wallet', it: 'Wallet Esterno', ru: 'Внешний кошелёк' },
  'Pagar → Usuário KorePay': { 'en-US': 'Send → KorePay User', es: 'Enviar → Usuario KorePay', fr: 'Envoyer → Utilisateur KorePay', de: 'Senden → KorePay-Nutzer', it: 'Invia → Utente KorePay', ru: 'Отправить → KorePay' },
  'KorePay Interno · Instantâneo': { 'en-US': 'KorePay Internal · Instant', es: 'KorePay Interno · Instantáneo', fr: 'KorePay Interne · Instantané', de: 'KorePay Intern · Sofort', it: 'KorePay Interno · Istantaneo', ru: 'Внутри KorePay · Мгновенно' },
  'Valor a enviar': { 'en-US': 'Amount to send', es: 'Monto a enviar', fr: 'Montant à envoyer', de: 'Sendebetrag', it: 'Importo da inviare', ru: 'Сумма отправки' },
  'Você está enviando': { 'en-US': 'You are sending', es: 'Estás enviando', fr: 'Vous envoyez', de: 'Sie senden', it: 'Stai inviando', ru: 'Вы отправляете' },
  'Confirmar e Pagar': { 'en-US': 'Confirm & Send', es: 'Confirmar y Enviar', fr: 'Confirmer et Envoyer', de: 'Bestätigen & Senden', it: 'Conferma e Invia', ru: 'Подтвердить и отправить' },
  'Processando pagamento...': { 'en-US': 'Processing payment...', es: 'Procesando pago...', fr: 'Traitement du paiement...', de: 'Zahlung wird verarbeitet...', it: 'Elaborazione pagamento...', ru: 'Обработка платежа...' },
  'Transferência enviada': { 'en-US': 'Transfer sent', es: 'Transferencia enviada', fr: 'Virement envoyé', de: 'Überweisung gesendet', it: 'Trasferimento inviato', ru: 'Перевод отправлен' },
  'Saque / Transferência': { 'en-US': 'Withdrawal / Transfer', es: 'Retiro / Transferencia', fr: 'Retrait / Virement', de: 'Auszahlung / Überweisung', it: 'Prelievo / Trasferimento', ru: 'Вывод / Перевод' },
  'Endereço Solana (Base58)': { 'en-US': 'Solana Address (Base58)', es: 'Dirección Solana (Base58)', fr: 'Adresse Solana (Base58)', de: 'Solana-Adresse (Base58)', it: 'Indirizzo Solana (Base58)', ru: 'Адрес Solana (Base58)' },
  'Endereço TRON (inicia com T...)': { 'en-US': 'TRON Address (starts with T...)', es: 'Dirección TRON (empieza con T...)', fr: 'Adresse TRON (commence par T...)', de: 'TRON-Adresse (beginnt mit T...)', it: 'Indirizzo TRON (inizia con T...)', ru: 'Адрес TRON (начинается с T...)' },
  'Taxa 1% · mín. $2.00 USDT': { 'en-US': '1% fee · min. $2.00 USDT', es: 'Comisión 1% · mín. $2.00 USDT', fr: 'Frais 1 % · min. 2,00 $ USDT', de: '1 % Gebühr · mind. 2,00 $ USDT', it: 'Commissione 1% · min. $2.00 USDT', ru: 'Комиссия 1% · мин. $2.00 USDT' },
  'Taxa 1% · mín. $3.50 USDT': { 'en-US': '1% fee · min. $3.50 USDT', es: 'Comisión 1% · mín. $3.50 USDT', fr: 'Frais 1 % · min. 3,50 $ USDT', de: '1 % Gebühr · mind. 3,50 $ USDT', it: 'Commissione 1% · min. $3.50 USDT', ru: 'Комиссия 1% · мин. $3.50 USDT' },
  'Taxa de rede': { 'en-US': 'Network fee', es: 'Comisión de red', fr: 'Frais réseau', de: 'Netzwerkgebühr', it: 'Commissione di rete', ru: 'Комиссия сети' },
  'Taxa operacional (1%)': { 'en-US': 'Service fee (1%)', es: 'Tarifa operativa (1%)', fr: 'Frais de service (1 %)', de: 'Servicegebühr (1 %)', it: 'Commissione di servizio (1%)', ru: 'Комиссия сервиса (1%)' },
  'Valor líquido enviado': { 'en-US': 'Net amount sent', es: 'Monto neto enviado', fr: 'Montant net envoyé', de: 'Nettobetrag gesendet', it: 'Importo netto inviato', ru: 'Отправлено чистыми' },
  'Total debitado': { 'en-US': 'Total debited', es: 'Total debitado', fr: 'Total débité', de: 'Gesamt abgebucht', it: 'Totale addebitato', ru: 'Всего списано' },
  'Destino': { 'en-US': 'Destination', es: 'Destino', fr: 'Destination', de: 'Ziel', it: 'Destinazione', ru: 'Получатель' },
  'Para': { 'en-US': 'To', es: 'Para', fr: 'Pour', de: 'An', it: 'A', ru: 'Кому' },
  'Rede': { 'en-US': 'Network', es: 'Red', fr: 'Réseau', de: 'Netzwerk', it: 'Rete', ru: 'Сеть' },
  'Rede / Canal': { 'en-US': 'Network / Channel', es: 'Red / Canal', fr: 'Réseau / Canal', de: 'Netzwerk / Kanal', it: 'Rete / Canale', ru: 'Сеть / Канал' },
  'Canal': { 'en-US': 'Channel', es: 'Canal', fr: 'Canal', de: 'Kanal', it: 'Canale', ru: 'Канал' },
  'Taxa': { 'en-US': 'Fee', es: 'Comisión', fr: 'Frais', de: 'Gebühr', it: 'Commissione', ru: 'Комиссия' },
  'Usuário não encontrado na KorePay.': { 'en-US': 'User not found on KorePay.', es: 'Usuario no encontrado en KorePay.', fr: 'Utilisateur introuvable sur KorePay.', de: 'Nutzer bei KorePay nicht gefunden.', it: 'Utente non trovato su KorePay.', ru: 'Пользователь не найден в KorePay.' },
  'Selecione um usuário KorePay válido.': { 'en-US': 'Select a valid KorePay user.', es: 'Selecciona un usuario KorePay válido.', fr: 'Sélectionnez un utilisateur KorePay valide.', de: 'Wählen Sie einen gültigen KorePay-Nutzer.', it: 'Seleziona un utente KorePay valido.', ru: 'Выберите корректного пользователя KorePay.' },
  'Falha ao processar transferência.': { 'en-US': 'Failed to process transfer.', es: 'Error al procesar la transferencia.', fr: 'Échec du virement.', de: 'Überweisung fehlgeschlagen.', it: 'Errore nel trasferimento.', ru: 'Ошибка при обработке перевода.' },

  // Card Panel
  'Dados do Cartão': { 'en-US': 'Card Details', es: 'Datos de la Tarjeta', fr: 'Données de la Carte', de: 'Kartendaten', it: 'Dati della Carta', ru: 'Данные карты' },
  'Toque no cartão para ver os dados confidenciais': { 'en-US': 'Tap the card to view sensitive details', es: 'Toca la tarjeta para ver los datos confidenciales', fr: 'Touchez la carte pour voir les données sensibles', de: 'Tippen Sie auf die Karte für vertrauliche Daten', it: 'Tocca la carta per vedere i dati riservati', ru: 'Нажмите на карту, чтобы увидеть реквизиты' },
  'Toque para copiar cada campo': { 'en-US': 'Tap to copy each field', es: 'Toca para copiar cada campo', fr: 'Touchez pour copier chaque champ', de: 'Zum Kopieren antippen', it: 'Tocca per copiare ogni campo', ru: 'Нажмите, чтобы скопировать' },
  'Descriptografando Dados...': { 'en-US': 'Decrypting Details...', es: 'Descifrando Datos...', fr: 'Déchiffrement...', de: 'Daten werden entschlüsselt...', it: 'Decrittazione dati...', ru: 'Расшифровка данных...' },
  'Descriptografando dados de segurança...': { 'en-US': 'Decrypting security details...', es: 'Descifrando datos de seguridad...', fr: 'Déchiffrement des données de sécurité...', de: 'Sicherheitsdaten werden entschlüsselt...', it: 'Decrittazione dati di sicurezza...', ru: 'Расшифровка данных безопасности...' },
  'Dados do cartão descriptografados com sucesso!': { 'en-US': 'Card details decrypted successfully!', es: '¡Datos de la tarjeta descifrados!', fr: 'Données de la carte déchiffrées !', de: 'Kartendaten erfolgreich entschlüsselt!', it: 'Dati carta decrittati con successo!', ru: 'Данные карты успешно расшифрованы!' },
  'Alterar PIN': { 'en-US': 'Change PIN', es: 'Cambiar PIN', fr: 'Changer le PIN', de: 'PIN ändern', it: 'Cambia PIN', ru: 'Сменить ПИН' },
  'ALTERAR PIN DO CARTÃO': { 'en-US': 'CHANGE CARD PIN', es: 'CAMBIAR PIN DE TARJETA', fr: 'CHANGER LE PIN CARTE', de: 'KARTEN-PIN ÄNDERN', it: 'CAMBIA PIN CARTA', ru: 'СМЕНА ПИН-КОДА КАРТЫ' },
  'Novo PIN (4 dígitos)': { 'en-US': 'New PIN (4 digits)', es: 'Nuevo PIN (4 dígitos)', fr: 'Nouveau PIN (4 chiffres)', de: 'Neue PIN (4 Ziffern)', it: 'Nuovo PIN (4 cifre)', ru: 'Новый ПИН (4 цифры)' },
  'Senha/PIN do cartão alterado com sucesso!': { 'en-US': 'Card PIN updated successfully!', es: '¡PIN de la tarjeta actualizado!', fr: 'PIN de la carte mis à jour !', de: 'Karten-PIN erfolgreich geändert!', it: 'PIN della carta aggiornato!', ru: 'ПИН-код карты успешно изменён!' },
  'Adicionar à Apple Wallet': { 'en-US': 'Add to Apple Wallet', es: 'Añadir a Apple Wallet', fr: 'Ajouter à Apple Wallet', de: 'Zu Apple Wallet hinzufügen', it: 'Aggiungi a Apple Wallet', ru: 'Добавить в Apple Wallet' },
  'TITULAR': { 'en-US': 'CARDHOLDER', es: 'TITULAR', fr: 'TITULAIRE', de: 'INHABER', it: 'TITOLARE', ru: 'ВЛАДЕЛЕЦ' },
  'TITULAR DO CARTÃO': { 'en-US': 'CARDHOLDER', es: 'TITULAR DE LA TARJETA', fr: 'TITULAIRE DE LA CARTE', de: 'KARTENINHABER', it: 'TITOLARE DELLA CARTA', ru: 'ВЛАДЕЛЕЦ КАРТЫ' },
  'Módulo de Cartão Bloqueado': { 'en-US': 'Card Module Locked', es: 'Módulo de Tarjeta Bloqueado', fr: 'Module Carte Verrouillé', de: 'Kartenmodul gesperrt', it: 'Modulo Carta Bloccato', ru: 'Модуль карты заблокирован' },
  'Criptografia de ponta a ponta': { 'en-US': 'End-to-end encryption', es: 'Cifrado de extremo a extremo', fr: 'Chiffrement de bout en bout', de: 'Ende-zu-Ende-Verschlüsselung', it: 'Crittografia end-to-end', ru: 'Сквозное шифрование' },
  'Ambiente criptografado · Emissão Oficial Visa': { 'en-US': 'Encrypted environment · Official Visa Issuance', es: 'Entorno cifrado · Emisión Oficial Visa', fr: 'Environnement chiffré · Émission Officielle Visa', de: 'Verschlüsselte Umgebung · Offizielle Visa-Ausgabe', it: 'Ambiente crittografato · Emissione Ufficiale Visa', ru: 'Зашифрованная среда · Официальный выпуск Visa' },
  'Pausar cartão': { 'en-US': 'Freeze card', es: 'Pausar tarjeta', fr: 'Geler la carte', de: 'Karte pausieren', it: 'Metti in pausa', ru: 'Заморозить карту' },
  'Reativar cartão': { 'en-US': 'Unfreeze card', es: 'Reactivar tarjeta', fr: 'Réactiver la carte', de: 'Karte entsperren', it: 'Riattiva carta', ru: 'Разморозить карту' },
  'Ocultar dados': { 'en-US': 'Hide details', es: 'Ocultar datos', fr: 'Masquer les données', de: 'Daten ausblenden', it: 'Nascondi dati', ru: 'Скрыть данные' },
  'Mostrar dados': { 'en-US': 'Show details', es: 'Mostrar datos', fr: 'Afficher les données', de: 'Daten anzeigen', it: 'Mostra dati', ru: 'Показать данные' },

  // Receipt / Transaction Modal
  'Fechar comprovante': { 'en-US': 'Close receipt', es: 'Cerrar comprobante', fr: 'Fermer le reçu', de: 'Beleg schließen', it: 'Chiudi ricevuta', ru: 'Закрыть квитанцию' },
  'Detalhes técnicos do comprovante': { 'en-US': 'Technical receipt details', es: 'Detalles técnicos del comprobante', fr: 'Détails techniques du reçu', de: 'Technische Belegdetails', it: 'Dettagli tecnici ricevuta', ru: 'Технические детали чека' },
  'Protocolo (Ledger ID)': { 'en-US': 'Reference (Ledger ID)', es: 'Protocolo (Ledger ID)', fr: 'Référence (Ledger ID)', de: 'Referenz (Ledger ID)', it: 'Protocollo (Ledger ID)', ru: 'Номер операции (Ledger ID)' },
  'Data / Hora': { 'en-US': 'Date / Time', es: 'Fecha / Hora', fr: 'Date / Heure', de: 'Datum / Uhrzeit', it: 'Data / Ora', ru: 'Дата / Время' },
  'Momento': { 'en-US': 'Timestamp', es: 'Fecha', fr: 'Date', de: 'Zeitpunkt', it: 'Data', ru: 'Время' },
  'Valor da compra': { 'en-US': 'Purchase amount', es: 'Monto de compra', fr: 'Montant de l’achat', de: 'Kaufbetrag', it: 'Importo acquisto', ru: 'Сумма покупки' },
  'Câmbio': { 'en-US': 'Exchange rate', es: 'Tipo de cambio', fr: 'Taux de change', de: 'Wechselkurs', it: 'Cambio', ru: 'Курс обмена' },
  'Local': { 'en-US': 'Location', es: 'Ubicación', fr: 'Lieu', de: 'Ort', it: 'Luogo', ru: 'Место' },
  'Categoria': { 'en-US': 'Category', es: 'Categoría', fr: 'Catégorie', de: 'Kategorie', it: 'Categoria', ru: 'Категория' },
  'Ver na Blockchain': { 'en-US': 'View on Blockchain', es: 'Ver en Blockchain', fr: 'Voir sur la Blockchain', de: 'In der Blockchain ansehen', it: 'Vedi su Blockchain', ru: 'Открыть в блокчейне' },
  'Hash da Transação': { 'en-US': 'Transaction Hash', es: 'Hash de Transacción', fr: 'Hash de Transaction', de: 'Transaktions-Hash', it: 'Hash Transazione', ru: 'Хэш транзакции' },
  'ID da Transação': { 'en-US': 'Transaction ID', es: 'ID de Transacción', fr: 'ID de Transaction', de: 'Transaktions-ID', it: 'ID Transazione', ru: 'ID транзакции' },
  'Hash / Referência': { 'en-US': 'Hash / Reference', es: 'Hash / Referencia', fr: 'Hash / Référence', de: 'Hash / Referenz', it: 'Hash / Riferimento', ru: 'Хэш / Ссылка' },
  'Baixar PNG': { 'en-US': 'Download PNG', es: 'Descargar PNG', fr: 'Télécharger PNG', de: 'PNG herunterladen', it: 'Scarica PNG', ru: 'Скачать PNG' },
  'Exportar PDF': { 'en-US': 'Export PDF', es: 'Exportar PDF', fr: 'Exporter PDF', de: 'PDF exportieren', it: 'Esporta PDF', ru: 'Экспорт PDF' },

  // KYC & Onboarding
  'Verificação de identidade': { 'en-US': 'Identity verification', es: 'Verificación de identidad', fr: 'Vérification d’identité', de: 'Identitätsprüfung', it: 'Verifica identità', ru: 'Проверка личности' },
  'Identidade verificada': { 'en-US': 'Identity verified', es: 'Identidad verificada', fr: 'Identité vérifiée', de: 'Identität bestätigt', it: 'Identità verificata', ru: 'Личность подтверждена' },
  'Iniciar Validação de Identidade Visa': { 'en-US': 'Start Visa Identity Verification', es: 'Iniciar Verificación de Identidad Visa', fr: 'Démarrer la Vérification Visa', de: 'Visa-Identitätsprüfung starten', it: 'Avvia Verifica Identità Visa', ru: 'Начать проверку личности Visa' },
  'Continuar para verificação': { 'en-US': 'Continue to verification', es: 'Continuar a la verificación', fr: 'Continuer vers la vérification', de: 'Weiter zur Prüfung', it: 'Continua alla verifica', ru: 'Перейти к проверке' },
  'Documentos em análise': { 'en-US': 'Documents under review', es: 'Documentos en revisión', fr: 'Documents en cours d’examen', de: 'Dokumente in Prüfung', it: 'Documenti in verifica', ru: 'Документы на проверке' },
  'Verificação em andamento': { 'en-US': 'Verification in progress', es: 'Verificación en curso', fr: 'Vérification en cours', de: 'Prüfung läuft', it: 'Verifica in corso', ru: 'Идёт проверка' },
  'Verificação recusada': { 'en-US': 'Verification declined', es: 'Verificación rechazada', fr: 'Vérification refusée', de: 'Prüfung abgelehnt', it: 'Verifica rifiutata', ru: 'Проверка отклонена' },
  'Cadastro em análise pela KorePay': { 'en-US': 'Application under KorePay review', es: 'Registro en revisión por KorePay', fr: 'Dossier en cours d’examen KorePay', de: 'Antrag in Prüfung durch KorePay', it: 'Richiesta in revisione KorePay', ru: 'Заявка на проверке KorePay' },
  'Revisão interna em andamento': { 'en-US': 'Internal review in progress', es: 'Revisión interna en curso', fr: 'Examen interne en cours', de: 'Interne Prüfung läuft', it: 'Revisione interna in corso', ru: 'Идёт внутренняя проверка' },
  'Aprovação final da equipe KorePay': { 'en-US': 'Final approval by KorePay team', es: 'Aprobación final del equipo KorePay', fr: 'Approbation finale par KorePay', de: 'Endgültige Freigabe durch KorePay', it: 'Approvazione finale team KorePay', ru: 'Финальное одобрение KorePay' },
  'Análise de documentos e revisão KorePay': { 'en-US': 'Document analysis & KorePay review', es: 'Análisis de documentos y revisión KorePay', fr: 'Analyse des documents et examen KorePay', de: 'Dokumentenprüfung & KorePay-Freigabe', it: 'Analisi documenti e revisione KorePay', ru: 'Проверка документов и одобрение KorePay' },
  'Liberação do Cartão Visa + aviso no Telegram': { 'en-US': 'Visa Card release + Telegram alert', es: 'Emisión de Tarjeta Visa + aviso en Telegram', fr: 'Émission Carte Visa + alerte Telegram', de: 'Visa-Kartenfreigabe + Telegram-Hinweis', it: 'Rilascio Carta Visa + avviso Telegram', ru: 'Выпуск карты Visa + уведомление в Telegram' },
  'Documento oficial (RG, CNH ou Passaporte)': { 'en-US': 'Official ID (National ID, Driver’s License or Passport)', es: 'Documento oficial (DNI, Licencia o Pasaporte)', fr: 'Pièce d’identité officielle (CNI, Permis ou Passeport)', de: 'Amtlicher Ausweis (Personalausweis, Führerschein oder Pass)', it: 'Documento ufficiale (CI, Patente o Passaporto)', ru: 'Официальный документ (паспорт или права)' },
  'Reconhecimento facial com câmera (Selfie)': { 'en-US': 'Facial recognition with camera (Selfie)', es: 'Reconocimiento facial con cámara (Selfie)', fr: 'Reconnaissance faciale (Selfie)', de: 'Gesichtserkennung per Kamera (Selfie)', it: 'Riconoscimento facciale con fotocamera (Selfie)', ru: 'Распознавание лица (селфи)' },
  'Etapa 1 de 2 · Perfil cadastral': { 'en-US': 'Step 1 of 2 · Account Profile', es: 'Paso 1 de 2 · Perfil', fr: 'Étape 1 sur 2 · Profil', de: 'Schritt 1 von 2 · Profil', it: 'Fase 1 di 2 · Profilo', ru: 'Шаг 1 из 2 · Профиль' },
  'Etapa 2 de 2 · Verificação Visa': { 'en-US': 'Step 2 of 2 · Visa Verification', es: 'Paso 2 de 2 · Verificación Visa', fr: 'Étape 2 sur 2 · Vérification Visa', de: 'Schritt 2 von 2 · Visa-Prüfung', it: 'Fase 2 di 2 · Verifica Visa', ru: 'Шаг 2 из 2 · Проверка Visa' },
  'Dados de Contato para Liberar o Cartão': { 'en-US': 'Contact Details to Unlock Card', es: 'Datos de Contacto para Activar Tarjeta', fr: 'Coordonnées pour Activer la Carte', de: 'Kontaktdaten für Kartenfreigabe', it: 'Dati di Contatto per Attivare la Carta', ru: 'Контактные данные для выпуска карты' },
  'Confirmar Dados e Liberar Cartão': { 'en-US': 'Confirm Details & Unlock Card', es: 'Confirmar Datos y Activar Tarjeta', fr: 'Confirmer et Activer la Carte', de: 'Daten bestätigen & Karte freischalten', it: 'Conferma Dati e Attiva Carta', ru: 'Подтвердить и активировать карту' },
  'Aceitar e ativar cartão': { 'en-US': 'Accept & activate card', es: 'Aceptar y activar tarjeta', fr: 'Accepter et activer la carte', de: 'Akzeptieren & Karte aktivieren', it: 'Accetta e attiva carta', ru: 'Принять и активировать карту' },
  'Você precisa marcar todos os 4 itens acima para continuar.': { 'en-US': 'You must check all 4 items above to continue.', es: 'Debes marcar los 4 ítems anteriores para continuar.', fr: 'Vous devez cocher les 4 cases ci-dessus pour continuer.', de: 'Bitte alle 4 Punkte oben ankreuzen, um fortzufahren.', it: 'Devi selezionare tutte e 4 le voci sopra per continuare.', ru: 'Отметьте все 4 пункта выше, чтобы продолжить.' },
  'Contratos do titular': { 'en-US': 'Cardholder agreements', es: 'Acuerdos del titular', fr: 'Accords du titulaire', de: 'Karteninhaber-Vereinbarungen', it: 'Accordi del titolare', ru: 'Соглашения держателя карты' },
  'Termos do Cartão': { 'en-US': 'Card Terms', es: 'Términos de la Tarjeta', fr: 'Conditions de la Carte', de: 'Kartenbedingungen', it: 'Termini della Carta', ru: 'Условия карты' },
  'Termos do Cartão Visa': { 'en-US': 'Visa Card Terms', es: 'Términos de la Tarjeta Visa', fr: 'Conditions de la Carte Visa', de: 'Visa-Kartenbedingungen', it: 'Termini della Carta Visa', ru: 'Условия карты Visa' },
  'Termos de Serviço KorePay': { 'en-US': 'KorePay Terms of Service', es: 'Términos de Servicio KorePay', fr: 'Conditions d’Utilisation KorePay', de: 'KorePay Nutzungsbedingungen', it: 'Termini di Servizio KorePay', ru: 'Условия использования KorePay' },
  'Termos de Serviço da plataforma KorePay': { 'en-US': 'KorePay Platform Terms of Service', es: 'Términos de Servicio de la plataforma KorePay', fr: 'Conditions de la plateforme KorePay', de: 'Nutzungsbedingungen der KorePay-Plattform', it: 'Termini di Servizio della piattaforma KorePay', ru: 'Условия платформы KorePay' },
  'Aviso de Assinatura Eletrônica (E-Sign)': { 'en-US': 'E-Sign Consent Notice', es: 'Aviso de Firma Electrónica (E-Sign)', fr: 'Avis de Signature Électronique (E-Sign)', de: 'Hinweis zur elektronischen Signatur (E-Sign)', it: 'Avviso Firma Elettronica (E-Sign)', ru: 'Уведомление об электронной подписи (E-Sign)' },
  'Assinatura Eletrônica': { 'en-US': 'E-Sign Consent', es: 'Firma Electrónica', fr: 'Signature Électronique', de: 'Elektronische Signatur', it: 'Firma Elettronica', ru: 'Электронная подпись' },
  'Sessão expirada': { 'en-US': 'Session expired', es: 'Sesión expirada', fr: 'Session expirée', de: 'Sitzung abgelaufen', it: 'Sessione scaduta', ru: 'Сессия истекла' },
  'Acesso Negado': { 'en-US': 'Access Denied', es: 'Acceso Denegado', fr: 'Accès Refusé', de: 'Zugriff verweigert', it: 'Accesso Negato', ru: 'Доступ запрещён' },
  'Validando código...': { 'en-US': 'Validating code...', es: 'Validando código...', fr: 'Validation du code...', de: 'Code wird geprüft...', it: 'Verifica codice...', ru: 'Проверка кода...' },
  'Código de convite inválido.': { 'en-US': 'Invalid invite code.', es: 'Código de invitación inválido.', fr: 'Code d’invitation invalide.', de: 'Ungültiger Einladungscode.', it: 'Codice invito non valido.', ru: 'Неверный код приглашения.' },
  'Digite seu código de convite.': { 'en-US': 'Enter your invite code.', es: 'Ingresa tu código de invitación.', fr: 'Saisissez votre code d’invitation.', de: 'Geben Sie Ihren Einladungscode ein.', it: 'Inserisci il tuo codice invito.', ru: 'Введите код приглашения.' },
  'Username em uso. Escolha outro.': { 'en-US': 'Username already taken. Choose another.', es: 'Usuario en uso. Elige otro.', fr: 'Nom d’utilisateur déjà pris.', de: 'Benutzername bereits vergeben.', it: 'Nome utente già in uso.', ru: 'Имя уже занято. Выберите другое.' },

  // Transaction descriptions (from backend ledger)
  'Depósito USDT': { 'en-US': 'USDT Deposit', es: 'Depósito USDT', fr: 'Dépôt USDT', de: 'USDT-Einzahlung', it: 'Deposito USDT', ru: 'Пополнение USDT' },
  'Saque USDT': { 'en-US': 'USDT Withdrawal', es: 'Retiro USDT', fr: 'Retrait USDT', de: 'USDT-Auszahlung', it: 'Prelievo USDT', ru: 'Вывод USDT' },
  'Retenção no cartão': { 'en-US': 'Card hold', es: 'Retención en tarjeta', fr: 'Pré-autorisation carte', de: 'Kartenreservierung', it: 'Pre-autorizzazione carta', ru: 'Холд по карте' },
  'Compra no cartão': { 'en-US': 'Card purchase', es: 'Compra con tarjeta', fr: 'Achat par carte', de: 'Kartenzahlung', it: 'Acquisto con carta', ru: 'Покупка по карте' },
  'Compra recusada': { 'en-US': 'Declined purchase', es: 'Compra rechazada', fr: 'Achat refusé', de: 'Zahlung abgelehnt', it: 'Acquisto rifiutato', ru: 'Покупка отклонена' },
  'Entrada · Solana (SPL)': { 'en-US': 'Incoming · Solana (SPL)', es: 'Entrada · Solana (SPL)', fr: 'Entrée · Solana (SPL)', de: 'Eingang · Solana (SPL)', it: 'Entrata · Solana (SPL)', ru: 'Поступление · Solana (SPL)' },
  'Entrada · TRON (TRC-20)': { 'en-US': 'Incoming · TRON (TRC-20)', es: 'Entrada · TRON (TRC-20)', fr: 'Entrée · TRON (TRC-20)', de: 'Eingang · TRON (TRC-20)', it: 'Entrata · TRON (TRC-20)', ru: 'Поступление · TRON (TRC-20)' },
  'Saída · Solana (SPL)': { 'en-US': 'Outgoing · Solana (SPL)', es: 'Salida · Solana (SPL)', fr: 'Sortie · Solana (SPL)', de: 'Ausgang · Solana (SPL)', it: 'Uscita · Solana (SPL)', ru: 'Вывод · Solana (SPL)' },
  'Saída · TRON (TRC-20)': { 'en-US': 'Outgoing · TRON (TRC-20)', es: 'Salida · TRON (TRC-20)', fr: 'Sortie · TRON (TRC-20)', de: 'Ausgang · TRON (TRC-20)', it: 'Uscita · TRON (TRC-20)', ru: 'Вывод · TRON (TRC-20)' },
  'Atenção:': { 'en-US': 'Attention:', es: 'Atención:', fr: 'Attention :', de: 'Achtung:', it: 'Attenzione:', ru: 'Внимание:' },
  'Segurança:': { 'en-US': 'Security:', es: 'Seguridad:', fr: 'Sécurité :', de: 'Sicherheit:', it: 'Sicurezza:', ru: 'Безопасность:' },
};

// Dynamic regex patterns for interpolated phrases
const PATTERN_RULES: Array<{
  rx: RegExp;
  replace: (m: RegExpMatchArray, lang: LangCode) => string;
}> = [
  {
    rx: /^Olá,\s*(.+)$/,
    replace: (m, lang) => {
      const p: Record<LangCode, string> = { 'en-US': 'Hello, ', es: 'Hola, ', fr: 'Bonjour, ', de: 'Hallo, ', it: 'Ciao, ', ru: 'Привет, ' };
      return `${p[lang]}${m[1]}`;
    }
  },
  {
    rx: /^Bem-vindo,\s*(.+)$/,
    replace: (m, lang) => {
      const p: Record<LangCode, string> = { 'en-US': 'Welcome, ', es: 'Bienvenido, ', fr: 'Bienvenue, ', de: 'Willkommen, ', it: 'Benvenuto, ', ru: 'Добро пожаловать, ' };
      return `${p[lang]}${m[1]}`;
    }
  },
  {
    rx: /^Compra consolidada\s*-\s*(.+)$/i,
    replace: (m, lang) => {
      const p: Record<LangCode, string> = { 'en-US': 'Settled purchase - ', es: 'Compra confirmada - ', fr: 'Achat confirmé - ', de: 'Abgerechnet - ', it: 'Acquisto confermato - ', ru: 'Подтверждённая покупка - ' };
      return `${p[lang]}${m[1]}`;
    }
  },
  {
    rx: /^Recusada:\s*(.+)$/i,
    replace: (m, lang) => {
      const p: Record<LangCode, string> = { 'en-US': 'Declined: ', es: 'Rechazada: ', fr: 'Refusée : ', de: 'Abgelehnt: ', it: 'Rifiutata: ', ru: 'Отклонено: ' };
      return `${p[lang]}${m[1]}`;
    }
  },
  {
    rx: /^Envio KorePay\s*→\s*(.+)$/i,
    replace: (m, lang) => {
      const p: Record<LangCode, string> = { 'en-US': 'KorePay Transfer → ', es: 'Envío KorePay → ', fr: 'Envoi KorePay → ', de: 'KorePay-Sendung → ', it: 'Invio KorePay → ', ru: 'Перевод KorePay → ' };
      return `${p[lang]}${m[1]}`;
    }
  },
  {
    rx: /^Recebido KorePay\s*←\s*(.+)$/i,
    replace: (m, lang) => {
      const p: Record<LangCode, string> = { 'en-US': 'Received KorePay ← ', es: 'Recibido KorePay ← ', fr: 'Reçu KorePay ← ', de: 'Erhalten KorePay ← ', it: 'Ricevuto KorePay ← ', ru: 'Получено KorePay ← ' };
      return `${p[lang]}${m[1]}`;
    }
  },
  {
    rx: /^Passo\s+(\d+)\s+de\s+(\d+)(.*)$/i,
    replace: (m, lang) => {
      const t: Record<LangCode, string> = {
        'en-US': `Step ${m[1]} of ${m[2]}${m[3]}`,
        es: `Paso ${m[1]} de ${m[2]}${m[3]}`,
        fr: `Étape ${m[1]} sur ${m[2]}${m[3]}`,
        de: `Schritt ${m[1]} von ${m[2]}${m[3]}`,
        it: `Passaggio ${m[1]} di ${m[2]}${m[3]}`,
        ru: `Шаг ${m[1]} из ${m[2]}${m[3]}`
      };
      return t[lang];
    }
  },
  {
    rx: /^DISPOSITIVOS CONECTADOS\s*\((\d+)\)$/i,
    replace: (m, lang) => {
      const t: Record<LangCode, string> = {
        'en-US': `CONNECTED DEVICES (${m[1]})`,
        es: `DISPOSITIVOS CONECTADOS (${m[1]})`,
        fr: `APPAREILS CONNECTÉS (${m[1]})`,
        de: `VERBUNDENE GERÄTE (${m[1]})`,
        it: `DISPOSITIVI CONNESSI (${m[1]})`,
        ru: `ПОДКЛЮЧЁННЫЕ УСТРОЙСТВА (${m[1]})`
      };
      return t[lang];
    }
  },
  {
    rx: /^EXIGIR BIOMETRIA \/ PIN PARA$/i,
    replace: (_m, lang) => {
      const t: Record<LangCode, string> = {
        'en-US': 'REQUIRE BIOMETRICS / PIN FOR',
        es: 'EXIGIR BIOMETRÍA / PIN PARA',
        fr: 'EXIGER BIOMÉTRIE / PIN POUR',
        de: 'BIOMETRIE / PIN ERFORDERLICH FÜR',
        it: 'RICHIEDI BIOMETRIA / PIN PER',
        ru: 'ТРЕБОВАТЬ БИОМЕТРИЮ / ПИН ДЛЯ'
      };
      return t[lang];
    }
  },
  {
    rx: /^HORÁRIO SEGURO & LIMITES PRÓPRIOS$/i,
    replace: (_m, lang) => {
      const t: Record<LangCode, string> = {
        'en-US': 'QUIET HOURS & PERSONAL LIMITS',
        es: 'HORARIO SEGURO Y LÍMITES PROPIOS',
        fr: 'HORAIRES SÛRS ET LIMITES',
        de: 'SICHERE ZEITEN & EIGENE LIMITS',
        it: 'ORARIO SICURO E LIMITI PERSONALI',
        ru: 'БЕЗОПАСНЫЕ ЧАСЫ И ЛИМИТЫ'
      };
      return t[lang];
    }
  }
];

export function translateText(raw: string, lang: AppLang): string {
  if (!raw || lang === 'pt-BR') return raw;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length < 2) return raw;
  // Never touch addresses, emails, handles, pure numbers/currency
  if (
    /^[@$#€£¥\d.,+\-:/()•\s]+$/.test(trimmed) ||
    /^0x[a-fA-F0-9]{10,}$/.test(trimmed) ||
    /^T[1-9A-HJ-NP-Za-km-z]{30,}$/.test(trimmed) ||
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)
  ) {
    return raw;
  }

  const exact = EXACT_PHRASES[trimmed];
  if (exact) {
    const out = exact[lang];
    return raw.replace(trimmed, out);
  }

  for (const rule of PATTERN_RULES) {
    const m = trimmed.match(rule.rx);
    if (m) {
      const out = rule.replace(m, lang);
      return raw.replace(trimmed, out);
    }
  }

  return raw;
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'NOSCRIPT', 'SVG', 'PATH', 'TEXTAREA']);
const ATTRS = ['placeholder', 'title', 'aria-label'] as const;

interface NodeCache {
  src: string;
  lastOut: string;
}

const textNodeCache = new WeakMap<Text, NodeCache>();
const attrCache = new WeakMap<Element, Record<string, NodeCache>>();

function isSkippable(node: Node | null): boolean {
  let el: Element | null = node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement || null;
  while (el) {
    if (SKIP_TAGS.has(el.tagName) || el.hasAttribute('data-no-translate')) return true;
    el = el.parentElement;
  }
  return false;
}

function processTextNode(node: Text, lang: AppLang) {
  if (isSkippable(node)) return;
  const cur = node.nodeValue || '';
  if (!cur.trim()) return;

  let entry = textNodeCache.get(node);
  if (!entry) {
    entry = { src: cur, lastOut: cur };
    textNodeCache.set(node, entry);
  } else if (cur !== entry.lastOut) {
    // React updated the text content -> refresh canonical source
    entry.src = cur;
    entry.lastOut = cur;
  }

  const next = lang === 'pt-BR' ? entry.src : translateText(entry.src, lang);
  if (next !== cur) {
    entry.lastOut = next;
    node.nodeValue = next;
  }
}

function processElementAttrs(el: Element, lang: AppLang) {
  if (isSkippable(el)) return;
  let map = attrCache.get(el);
  for (const attr of ATTRS) {
    const cur = el.getAttribute(attr);
    if (!cur || !cur.trim()) continue;
    if (!map) {
      map = {};
      attrCache.set(el, map);
    }
    let entry = map[attr];
    if (!entry) {
      entry = { src: cur, lastOut: cur };
      map[attr] = entry;
    } else if (cur !== entry.lastOut) {
      entry.src = cur;
      entry.lastOut = cur;
    }
    const next = lang === 'pt-BR' ? entry.src : translateText(entry.src, lang);
    if (next !== cur) {
      entry.lastOut = next;
      el.setAttribute(attr, next);
    }
  }
}

function walkTree(root: Node, lang: AppLang) {
  if (root.nodeType === Node.TEXT_NODE) {
    processTextNode(root as Text, lang);
    return;
  }
  if (root.nodeType === Node.ELEMENT_NODE) {
    const el = root as Element;
    if (SKIP_TAGS.has(el.tagName) || el.hasAttribute('data-no-translate')) return;
    processElementAttrs(el, lang);
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let cur: Node | null = walker.nextNode();
  while (cur) {
    if (cur.nodeType === Node.TEXT_NODE) {
      processTextNode(cur as Text, lang);
    } else if (cur.nodeType === Node.ELEMENT_NODE) {
      processElementAttrs(cur as Element, lang);
    }
    cur = walker.nextNode();
  }
}

/**
 * Installs a lossless, reversible MutationObserver translator on a client root element.
 * Returns a cleanup function.
 */
export function attachAutoTranslator(root: HTMLElement, lang: AppLang): () => void {
  try {
    document.documentElement.lang = lang;
  } catch {}

  walkTree(root, lang);

  if (lang === 'pt-BR') {
    // Original pt-BR already restored; no observer needed while in pt-BR
    return () => {};
  }

  let rafPending = false;
  const dirtyNodes = new Set<Node>();

  const flush = () => {
    rafPending = false;
    for (const n of dirtyNodes) {
      if (n.isConnected) walkTree(n, lang);
    }
    dirtyNodes.clear();
  };

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'characterData') {
        dirtyNodes.add(m.target);
      } else if (m.type === 'attributes') {
        dirtyNodes.add(m.target);
      } else if (m.type === 'childList') {
        m.addedNodes.forEach((n) => dirtyNodes.add(n));
      }
    }
    if (!rafPending && dirtyNodes.size > 0) {
      rafPending = true;
      requestAnimationFrame(flush);
    }
  });

  observer.observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['placeholder', 'title', 'aria-label']
  });

  return () => {
    observer.disconnect();
    dirtyNodes.clear();
  };
}
