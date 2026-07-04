/**
 * ILAKIZA Health Lab System — Multi-Language Translations
 * Supported languages: English (en) | Kiswahili (sw)
 */

export type Language = 'en' | 'sw';

export interface TranslationDict {
  // ── Navigation ────────────────────────────────────────────────
  'nav.dashboard':        string;
  'nav.patients':         string;
  'nav.orderTests':       string;
  'nav.results':          string;
  'nav.newResults':       string;
  'nav.pendingResults':   string;
  'nav.reports':          string;
  'nav.analytics':        string;
  'nav.bulkReports':      string;
  'nav.billing':          string;
  'nav.payments':         string;
  'nav.expenses':         string;
  'nav.expenseReports':   string;
  'nav.patientRegister':  string;
  'nav.testCatalog':      string;
  'nav.otherPayments':    string;
  'nav.testTypes':        string;
  'nav.branches':         string;
  'nav.userManagement':   string;
  'nav.technicians':      string;
  'nav.backupCenter':     string;
  'nav.systemIntegrity':  string;
  'nav.syncLog':          string;
  'nav.notifications':    string;
  'nav.notificationSettings': string;
  'nav.settings':         string;
  'nav.labSettings':      string;
  'nav.drugDispensing':   string;
  'nav.drugSales':        string;
  'nav.drugSalesReport':  string;
  'nav.monthlyFinancial': string;
  'nav.revenueAudit':            string;
  'nav.revenueDashboard':        string;
  'nav.patientFinancialReports': string;
  'nav.inventory':        string;
  'nav.stockMovements':   string;
  'nav.logout':           string;

  // ── Common actions ────────────────────────────────────────────
  'action.save':          string;
  'action.cancel':        string;
  'action.delete':        string;
  'action.edit':          string;
  'action.add':           string;
  'action.search':        string;
  'action.close':         string;
  'action.submit':        string;
  'action.view':          string;
  'action.print':         string;
  'action.download':      string;
  'action.upload':        string;
  'action.refresh':       string;
  'action.back':          string;
  'action.confirm':       string;
  'action.restore':       string;
  'action.create':        string;
  'action.export':        string;
  'action.import':        string;
  'action.filter':        string;
  'action.clear':         string;
  'action.apply':         string;
  'action.run':           string;
  'action.generate':      string;
  'action.send':          string;
  'action.connect':       string;
  'action.disconnect':    string;
  'action.enable':        string;
  'action.disable':       string;
  'action.toggle':        string;
  'action.loading':       string;
  'action.saving':        string;
  'action.deleting':      string;

  // ── Common labels ─────────────────────────────────────────────
  'label.yes':            string;
  'label.no':             string;
  'label.all':            string;
  'label.none':           string;
  'label.name':           string;
  'label.date':           string;
  'label.time':           string;
  'label.status':         string;
  'label.type':           string;
  'label.amount':         string;
  'label.total':          string;
  'label.notes':          string;
  'label.description':    string;
  'label.category':       string;
  'label.actions':        string;
  'label.id':             string;
  'label.number':         string;
  'label.details':        string;
  'label.info':           string;
  'label.optional':       string;
  'label.required':       string;
  'label.noData':         string;
  'label.loading':        string;
  'label.error':          string;
  'label.success':        string;
  'label.warning':        string;
  'label.or':             string;
  'label.and':            string;
  'label.of':             string;
  'label.by':             string;
  'label.on':             string;
  'label.at':             string;
  'label.for':            string;
  'label.from':           string;
  'label.to':             string;
  'label.records':        string;
  'label.page':           string;
  'label.showing':        string;
  'label.searchPlaceholder': string;
  'label.noResults':      string;

  // ── Status ────────────────────────────────────────────────────
  'status.pending':       string;
  'status.inProgress':    string;
  'status.completed':     string;
  'status.cancelled':     string;
  'status.paid':          string;
  'status.unpaid':        string;
  'status.active':        string;
  'status.inactive':      string;
  'status.online':        string;
  'status.offline':       string;
  'status.syncing':       string;
  'status.synced':        string;
  'status.failed':        string;
  'status.success':       string;

  // ── Patient module ────────────────────────────────────────────
  'patient.title':        string;
  'patient.list':         string;
  'patient.register':     string;
  'patient.details':      string;
  'patient.fullName':     string;
  'patient.gender':       string;
  'patient.age':          string;
  'patient.ageUnit':      string;
  'patient.phone':        string;
  'patient.address':      string;
  'patient.dob':          string;
  'patient.patientId':    string;
  'patient.registeredAt': string;
  'patient.male':         string;
  'patient.female':       string;
  'patient.other':        string;
  'patient.years':        string;
  'patient.months':       string;
  'patient.days':         string;
  'patient.search':       string;
  'patient.noPatients':   string;
  'patient.deleteConfirm': string;
  'patient.deleteTitle':  string;
  'patient.deleteDesc':   string;
  'patient.editTitle':    string;
  'patient.newPatient':   string;
  'patient.registeredSuccess': string;
  'patient.updatedSuccess': string;
  'patient.deletedSuccess': string;
  'patient.nameRequired': string;
  'patient.invalidAge':   string;

  // ── Test / Order module ───────────────────────────────────────
  'test.title':           string;
  'test.orderTests':      string;
  'test.catalog':         string;
  'test.testName':        string;
  'test.category':        string;
  'test.price':           string;
  'test.unit':            string;
  'test.referenceRange':  string;
  'test.selectPatient':   string;
  'test.selectTests':     string;
  'test.selectedTests':   string;
  'test.noTestsSelected': string;
  'test.placeOrder':      string;
  'test.orderSuccess':    string;
  'test.searchTests':     string;
  'test.noTestsFound':    string;
  'test.addTest':         string;
  'test.editTest':        string;
  'test.deleteTest':      string;
  'test.testAdded':       string;
  'test.testUpdated':     string;
  'test.testDeleted':     string;
  'test.isActive':        string;
  'test.description':     string;

  // ── Results module ────────────────────────────────────────────
  'result.title':         string;
  'result.enterResult':   string;
  'result.resultValue':   string;
  'result.resultNotes':   string;
  'result.saveResult':    string;
  'result.resultSaved':   string;
  'result.deleteResult':  string;
  'result.resultDeleted': string;
  'result.newResults':    string;
  'result.pendingResults': string;
  'result.completedAt':   string;
  'result.orderedAt':     string;
  'result.noResults':     string;
  'result.allResults':    string;
  'result.readyToPrint':  string;
  'result.printReport':   string;

  // ── Billing module ────────────────────────────────────────────
  'billing.title':        string;
  'billing.billNumber':   string;
  'billing.totalAmount':  string;
  'billing.paymentStatus': string;
  'billing.paymentMethod': string;
  'billing.markPaid':     string;
  'billing.markUnpaid':   string;
  'billing.viewReceipt':  string;
  'billing.editBill':     string;
  'billing.deleteBill':   string;
  'billing.billUpdated':  string;
  'billing.billDeleted':  string;
  'billing.cash':         string;
  'billing.mpesa':        string;
  'billing.insurance':    string;
  'billing.bank':         string;
  'billing.noBills':      string;

  // ── Payments module ───────────────────────────────────────────
  'payment.title':        string;
  'payment.payerName':    string;
  'payment.serviceType':  string;
  'payment.paymentDate':  string;
  'payment.paymentMethod': string;
  'payment.addPayment':   string;
  'payment.editPayment':  string;
  'payment.deletePayment': string;
  'payment.paymentAdded': string;
  'payment.paymentUpdated': string;
  'payment.paymentDeleted': string;
  'payment.noPayments':   string;

  // ── Expenses module ───────────────────────────────────────────
  'expense.title':        string;
  'expense.expenseDate':  string;
  'expense.amount':       string;
  'expense.category':     string;
  'expense.description':  string;
  'expense.addExpense':   string;
  'expense.editExpense':  string;
  'expense.deleteExpense': string;
  'expense.expenseAdded': string;
  'expense.expenseUpdated': string;
  'expense.expenseDeleted': string;
  'expense.noExpenses':   string;
  'expense.reagents':     string;
  'expense.equipment':    string;
  'expense.maintenance':  string;
  'expense.utilities':    string;
  'expense.salaries':     string;
  'expense.rent':         string;
  'expense.transport':    string;
  'expense.stationery':   string;
  'expense.miscellaneous': string;

  // ── Dashboard module ──────────────────────────────────────────
  'dashboard.title':      string;
  'dashboard.welcome':    string;
  'dashboard.totalPatients': string;
  'dashboard.todayPatients': string;
  'dashboard.pendingTests': string;
  'dashboard.completedTests': string;
  'dashboard.totalRevenue': string;
  'dashboard.totalExpenses': string;
  'dashboard.netProfit':  string;
  'dashboard.recentPatients': string;
  'dashboard.monthlyOverview': string;
  'dashboard.revenue':    string;
  'dashboard.expenses':   string;
  'dashboard.profit':     string;
  'dashboard.viewAll':    string;
  'dashboard.noRecentPatients': string;
  'dashboard.quickActions': string;
  'dashboard.registerPatient': string;
  'dashboard.orderTest':  string;
  'dashboard.enterResult': string;
  'dashboard.viewBilling': string;

  // ── Reports / Analytics ───────────────────────────────────────
  'report.title':         string;
  'report.generate':      string;
  'report.patientReport': string;
  'report.labReport':     string;
  'report.dateFrom':      string;
  'report.dateTo':        string;
  'report.selectPatient': string;
  'report.noReport':      string;
  'report.analytics':     string;
  'report.bulkReports':   string;

  // ── User Management ───────────────────────────────────────────
  'user.title':           string;
  'user.username':        string;
  'user.fullName':        string;
  'user.email':           string;
  'user.role':            string;
  'user.password':        string;
  'user.newPassword':     string;
  'user.confirmPassword': string;
  'user.currentPassword': string;
  'user.addUser':         string;
  'user.editUser':        string;
  'user.deleteUser':      string;
  'user.userAdded':       string;
  'user.userUpdated':     string;
  'user.userDeleted':     string;
  'user.noUsers':         string;
  'user.admin':           string;
  'user.technician':      string;
  'user.receptionist':    string;
  'user.viewer':          string;
  'user.changePassword':  string;
  'user.passwordChanged': string;

  // ── Staff / Technicians ───────────────────────────────────────
  'staff.title':            string;
  'staff.subtitle':         string;
  'staff.search':           string;
  'staff.add':              string;
  'staff.edit':             string;
  'staff.fullName':         string;
  'staff.registrationNumber': string;
  'staff.licenseNumber':    string;
  'staff.phone':            string;
  'staff.email':            string;
  'staff.role':             string;
  'staff.status':           string;
  'staff.department':       string;
  'staff.selectDept':       string;
  'staff.notes':            string;
  'staff.nameRequired':     string;
  'staff.updated':          string;
  'staff.added':            string;
  'staff.saveFailed':       string;
  'staff.duplicateReg':     string;
  'staff.deleted':          string;
  'staff.deleteFailed':     string;
  'staff.confirmDelete':    string;
  'staff.deleteDesc':       string;
  'staff.empty':            string;
  'staff.noSearch':         string;
  'staff.loadFailed':       string;

  // ── Branches ──────────────────────────────────────────────────
  'branch.title':               string;
  'branch.subtitle':            string;
  'branch.search':              string;
  'branch.add':                 string;
  'branch.edit':                string;
  'branch.name':                string;
  'branch.code':                string;
  'branch.address':             string;
  'branch.phone':               string;
  'branch.email':               string;
  'branch.manager':             string;
  'branch.status':              string;
  'branch.active':              string;
  'branch.inactive':            string;
  'branch.total':               string;
  'branch.created':             string;
  'branch.nameRequired':        string;
  'branch.codeRequired':        string;
  'branch.duplicateCode':       string;
  'branch.added':               string;
  'branch.updated':             string;
  'branch.activated':           string;
  'branch.deactivated':         string;
  'branch.activate':            string;
  'branch.deactivate':          string;
  'branch.confirmActivate':     string;
  'branch.confirmDeactivate':   string;
  'branch.activateDesc':        string;
  'branch.deactivateDesc':      string;
  'branch.cannotDeactivateMain': string;
  'branch.saveFailed':          string;
  'branch.loadFailed':          string;
  'branch.empty':               string;
  'branch.noSearch':            string;
  'branch.selectBranch':        string;
  'branch.allBranches':         string;
  'user.passwordMismatch': string;
  'user.passwordTooShort': string;

  // ── Settings ──────────────────────────────────────────────────
  'settings.title':       string;
  'settings.subtitle':    string;
  'settings.accountInfo': string;
  'settings.personalInfo': string;
  'settings.systemInfo':  string;
  'settings.systemSection': string;
  'settings.personalSection': string;
  'settings.language':    string;
  'settings.languageLabel': string;
  'settings.languageSubtitle': string;
  'settings.selectLanguage': string;
  'settings.langEn':      string;
  'settings.langSw':      string;
  'settings.languageSaved': string;
  'settings.protection':  string;
  'settings.protectionOn': string;
  'settings.protectionOff': string;
  'settings.protectionDesc': string;
  'settings.backup':      string;
  'settings.backupNow':   string;
  'settings.recentBackups': string;
  'settings.noBackups':   string;
  'settings.signature':   string;
  'settings.version':     string;
  'settings.system':      string;
  'settings.copyright':   string;
  'settings.backupRestricted': string;
  'settings.adminOnly':   string;

  // ── Auth ──────────────────────────────────────────────────────
  'auth.signIn':          string;
  'auth.signingIn':       string;
  'auth.signOut':         string;
  'auth.username':        string;
  'auth.password':        string;
  'auth.usernamePlaceholder': string;
  'auth.passwordPlaceholder': string;
  'auth.agreeTerms':      string;
  'auth.userAgreement':   string;
  'auth.privacyPolicy':   string;
  'auth.contactAdmin':    string;
  'auth.invalidCredentials': string;
  'auth.acceptTerms':     string;
  'auth.enterCredentials': string;
  'auth.loginSuccess':    string;
  'auth.logoutSuccess':   string;
  'auth.credentials':     string;

  // ── Offline ───────────────────────────────────────────────────
  'offline.offline':      string;
  'offline.online':       string;
  'offline.syncing':      string;
  'offline.pendingSync':  string;
  'offline.syncNow':      string;
  'offline.offlineMode':  string;
  'offline.dataWillSync': string;

  // ── Protection ────────────────────────────────────────────────
  'protection.protected':   string;
  'protection.unprotected': string;
  'protection.modeOn':      string;
  'protection.modeOff':     string;

  // ── Access denied ─────────────────────────────────────────────
  'access.denied':        string;
  'access.noPermission':  string;
  'access.contactAdmin':  string;
  'access.goBack':        string;
  'access.goHome':        string;

  // ── System Integrity ──────────────────────────────────────────
  'integrity.title':      string;
  'integrity.subtitle':   string;
  'integrity.runCheck':   string;
  'integrity.checking':   string;
  'integrity.passed':     string;
  'integrity.failed':     string;
  'integrity.restorePoints': string;
  'integrity.createPoint': string;
  'integrity.noPoints':   string;
  'integrity.restoreFrom': string;
  'integrity.deletePoint': string;
  'integrity.moduleLock': string;
  'integrity.healthy':    string;
  'integrity.systemHealth': string;
  'integrity.lastChecked': string;

  // ── Backup ────────────────────────────────────────────────────
  'backup.title':         string;
  'backup.localBackup':   string;
  'backup.cloudBackup':   string;
  'backup.backupNow':     string;
  'backup.restore':       string;
  'backup.history':       string;
  'backup.encrypted':     string;
  'backup.format':        string;
  'backup.size':          string;
  'backup.noHistory':     string;

  // ── Confirmations ─────────────────────────────────────────────
  'confirm.deleteTitle':  string;
  'confirm.deleteDesc':   string;
  'confirm.areYouSure':   string;
  'confirm.undone':       string;
  'confirm.proceed':      string;

  // ── Auth (extended) ───────────────────────────────────────────
  'auth.welcomeBack':     string;

  // ── Actions (extended) ────────────────────────────────────────
  'action.new':           string;
  'action.update':        string;
  'action.saveChanges':   string;
  'action.searching':     string;
  'action.creating':      string;
  'action.checking':      string;
  'action.deleteAll':     string;
  'action.deletePermanently': string;
  'action.goBack':        string;
  'action.goHome':        string;
  'action.restoreNow':    string;
  'action.viewAll':       string;
  'action.viewReport':    string;

  // ── Labels (generic) ─────────────────────────────────────────
  'label.allStatus':      string;
  'label.amountTZS':      string;
  'label.fillRequired':   string;
  'label.latency':        string;
  'label.module':         string;
  'label.patient':        string;
  'label.route':          string;
  'label.table':          string;
  'label.tryDifferentSearch': string;
  'label.unknownError':   string;

  // ── Status badges ─────────────────────────────────────────────

  // ── Patient (extended) ────────────────────────────────────────
  'patient.totalPatients':    string;
  'patient.registerNew':      string;
  'patient.createRecord':     string;
  'patient.fillInfo':         string;
  'patient.information':      string;
  'patient.records':          string;
  'patient.searchPlaceholder': string;
  'patient.notFound':         string;
  'patient.notFoundDetail':   string;
  'patient.id':               string;
  'patient.fullNamePlaceholder': string;
  'patient.fullNameRequired': string;
  'patient.phonePlaceholder': string;
  'patient.selectGender':     string;
  'patient.addressPlaceholder': string;
  'patient.registered':       string;
  'patient.saved':            string;
  'patient.savedOffline':     string;
  'patient.updated':          string;
  'patient.deleted':          string;
  'patient.saveFailed':       string;
  'patient.loadFailed':       string;
  'patient.deleteFailed':     string;
  'patient.edit':             string;
  'patient.testOrders':       string;
  'patient.noTests':          string;
  'patient.deleteButton':     string;

  // ── Orders (extended) ─────────────────────────────────────────
  'order.subtitle':       string;
  'order.searchTests':    string;
  'order.selectPatient':  string;
  'order.selectTest':     string;
  'order.failed':         string;
  'order.new':            string;
  'order.deleted':        string;
  'order.deleteOrder':    string;
  'order.deleteTitle':    string;

  // ── Results (extended) ────────────────────────────────────────
  'result.subtitle':          string;
  'result.searchPlaceholder': string;
  'result.enterValue':        string;
  'result.saved':             string;
  'result.cleared':           string;
  'result.noMatch':           string;
  'result.noOrders':          string;
  'result.edit':              string;
  'result.enter':             string;
  'result.clear':             string;
  'result.save':              string;
  'result.resultDate':        string;
  'result.orderDate':         string;
  'result.newSubtitle':       string;
  'result.noNew':             string;
  'result.noViewed':          string;
  'result.newHint':           string;
  'result.viewed':            string;
  'result.viewedHistory':     string;
  'result.deleteAllTitle':    string;
  'result.notificationDeleted':   string;
  'result.notificationsDeleted':  string;
  'result.nothingToDelete':   string;
  'result.enterResults':      string;

  // ── Billing (extended) ────────────────────────────────────────
  'billing.loadFailed':       string;
  'billing.updated':          string;
  'billing.updateFailed':     string;
  'billing.deleted':          string;
  'billing.deleteFailed':     string;
  'billing.searchPlaceholder': string;
  'billing.billsAndReceipts': string;
  'billing.billNo':           string;
  'billing.deleteTitle':      string;
  'billing.deleteButton':     string;

  // ── Expenses (extended) ───────────────────────────────────────
  'expense.loadFailed':       string;
  'expense.updated':          string;
  'expense.recorded':         string;
  'expense.saveFailed':       string;
  'expense.deleted':          string;
  'expense.deleteFailed':     string;
  'expense.add':              string;
  'expense.edit':             string;
  'expense.records':          string;
  'expense.searchPlaceholder': string;
  'expense.allCategories':    string;
  'expense.descriptionPlaceholder': string;
  'expense.notes':            string;
  'expense.notesPlaceholder': string;
  'expense.selectCategory':   string;
  'expense.deleteTitle':      string;
  'expense.deleteConfirm':    string;
  'expense.deleteButton':     string;

  // ── Other Payments (extended) ─────────────────────────────────
  'payment.loadFailed':       string;
  'payment.updated':          string;
  'payment.recorded':         string;
  'payment.saveFailed':       string;
  'payment.deleted':          string;
  'payment.deleteFailed':     string;
  'payment.add':              string;
  'payment.edit':             string;
  'payment.records':          string;
  'payment.searchPlaceholder': string;
  'payment.addFirst':         string;
  'payment.deleteTitle':      string;
  'payment.deleteConfirm':    string;
  'payment.deleteButton':     string;

  // ── Test Types (extended) ─────────────────────────────────────
  'testType.loadFailed':      string;
  'testType.nameRequired':    string;
  'testType.priceRequired':   string;
  'testType.updated':         string;
  'testType.added':           string;
  'testType.saveFailed':      string;
  'testType.cannotDelete':    string;
  'testType.deleted':         string;
  'testType.deleteFailed':    string;
  'testType.add':             string;
  'testType.addNew':          string;
  'testType.edit':            string;
  'testType.searchPlaceholder': string;
  'testType.name':            string;
  'testType.price':           string;
  'testType.unit':            string;
  'testType.refRange':        string;
  'testType.description':     string;
  'testType.testsConfigured': string;
  'testType.deleteTitle':     string;

  // ── Users (extended) ──────────────────────────────────────────
  'user.usernameRequired':    string;
  'user.usernameInvalid':     string;
  'user.passwordShort':       string;
  'user.updated':             string;
  'user.created':             string;
  'user.cannotDeleteSelf':    string;
  'user.deleted':             string;
  'user.deleteFailed':        string;
  'user.systemUsers':         string;
  'user.addNewUser':          string;
  'user.updateUser':          string;
  'user.createUser':          string;
  'user.passwordPlaceholder': string;
  'user.deleteTitle':         string;

  // ── Roles ─────────────────────────────────────────────────────
  'role.admin':               string;
  'role.adminDesc':           string;
  'role.technician':          string;
  'role.technicianDesc':      string;
  'role.receptionist':        string;
  'role.receptionistDesc':    string;
  'role.viewer':              string;
  'role.viewerDesc':          string;

  // ── Access Denied (extended) ──────────────────────────────────
  'access.yourRole':          string;

  // ── Dashboard (extended) ──────────────────────────────────────
  'dashboard.registeredToday':    string;
  'dashboard.testsCompleted':     string;
  'dashboard.pendingResults':     string;
  'dashboard.awaitingEntry':      string;
  'dashboard.billingPayments':    string;
  'dashboard.allExpenses':        string;
  'dashboard.financialOverview':  string;
  'dashboard.revenueMinusExpenses': string;
  'dashboard.quickAccess':        string;

  // ── System Integrity (extended) ───────────────────────────────
  'integrity.check':              string;
  'integrity.checkPassed':        string;
  'integrity.modulesHealthy':     string;
  'integrity.checkFailed':        string;
  'integrity.moduleErrors':       string;
  'integrity.checkError':         string;
  'integrity.pointCreated':       string;
  'integrity.pointCreateFailed':  string;
  'integrity.restored':           string;
  'integrity.recordsFrom':        string;
  'integrity.issuesDuringRestore': string;
  'integrity.restoreFailed':      string;
  'integrity.pointDeleted':       string;
  'integrity.pointDownloaded':    string;
  'integrity.downloadFailed':     string;
  'integrity.pointsDesc':         string;
  'integrity.restoring':          string;
  'integrity.noPointsSaved':      string;
  'integrity.pointsHint':         string;
  'integrity.downloadIlz':        string;
  'integrity.restoreTitle':       string;
  'integrity.moduleMatrix':       string;
  'integrity.moduleMatrixDesc':   string;
  'integrity.accessTier':         string;
  'integrity.adminOnly':          string;
  'integrity.adminTech':          string;
  'integrity.allRoles':           string;
  'integrity.locked':             string;
  'integrity.open':               string;
  'integrity.lockedDesc':         string;
  'integrity.openDesc':           string;
  'integrity.adminConfigNote':    string;
  'integrity.howItWorks':         string;
  'integrity.restoreConfirmTitle': string;
  'integrity.deletePointTitle':   string;
  'integrity.deletePointConfirm': string;
}

// ── English dictionary ────────────────────────────────────────────────────
const en: TranslationDict = {
  // Navigation
  'nav.dashboard':        'Dashboard',
  'nav.patients':         'Patients',
  'nav.orderTests':       'Order Tests',
  'nav.results':          'Results',
  'nav.newResults':       'New Results',
  'nav.pendingResults':   'Pending Results',
  'nav.reports':          'Reports',
  'nav.analytics':        'Analytics',
  'nav.bulkReports':      'Bulk Reports',
  'nav.billing':          'Billing',
  'nav.payments':         'Payments',
  'nav.expenses':         'Expenses',
  'nav.expenseReports':   'Expense Reports',
  'nav.patientRegister':  'Patient Register',
  'nav.testCatalog':      'Test Catalog',
  'nav.otherPayments':    'Other Payments',
  'nav.testTypes':        'Test Catalog',
  'nav.branches':         'Branches',
  'nav.userManagement':   'User Management',
  'nav.technicians':      'Technicians',
  'nav.backupCenter':     'Backup Center',
  'nav.systemIntegrity':  'System Integrity',
  'nav.syncLog':          'Sync Log',
  'nav.notifications':    'Notification Center',
  'nav.notificationSettings': 'Notification Settings',
  'nav.settings':         'Settings',
  'nav.labSettings':      'Lab Settings',
  'nav.drugDispensing':   'Drug Dispensing',
  'nav.drugSales':        'Drug Sales',
  'nav.drugSalesReport':  'Drug Sales Report',
  'nav.monthlyFinancial': 'Monthly Financial',
  'nav.revenueAudit':            'Revenue Audit',
  'nav.revenueDashboard':        'Revenue Dashboard',
  'nav.patientFinancialReports': 'Patient Financial Reports',
  'nav.inventory':        'Inventory',
  'nav.stockMovements':   'Stock Movements',
  'nav.logout':           'Sign Out',

  // Common actions
  'action.save':          'Save',
  'action.cancel':        'Cancel',
  'action.delete':        'Delete',
  'action.edit':          'Edit',
  'action.add':           'Add',
  'action.search':        'Search',
  'action.close':         'Close',
  'action.submit':        'Submit',
  'action.view':          'View',
  'action.print':         'Print',
  'action.download':      'Download',
  'action.upload':        'Upload',
  'action.refresh':       'Refresh',
  'action.back':          'Back',
  'action.confirm':       'Confirm',
  'action.restore':       'Restore',
  'action.create':        'Create',
  'action.export':        'Export',
  'action.import':        'Import',
  'action.filter':        'Filter',
  'action.clear':         'Clear',
  'action.apply':         'Apply',
  'action.run':           'Run',
  'action.generate':      'Generate',
  'action.send':          'Send',
  'action.connect':       'Connect',
  'action.disconnect':    'Disconnect',
  'action.enable':        'Enable',
  'action.disable':       'Disable',
  'action.toggle':        'Toggle',
  'action.loading':       'Loading…',
  'action.saving':        'Saving…',
  'action.deleting':      'Deleting…',

  // Common labels
  'label.yes':            'Yes',
  'label.no':             'No',
  'label.all':            'All',
  'label.none':           'None',
  'label.name':           'Name',
  'label.date':           'Date',
  'label.time':           'Time',
  'label.status':         'Status',
  'label.type':           'Type',
  'label.amount':         'Amount',
  'label.total':          'Total',
  'label.notes':          'Notes',
  'label.description':    'Description',
  'label.category':       'Category',
  'label.actions':        'Actions',
  'label.id':             'ID',
  'label.number':         'Number',
  'label.details':        'Details',
  'label.info':           'Information',
  'label.optional':       'Optional',
  'label.required':       'Required',
  'label.noData':         'No data available',
  'label.loading':        'Loading…',
  'label.error':          'Error',
  'label.success':        'Success',
  'label.warning':        'Warning',
  'label.or':             'or',
  'label.and':            'and',
  'label.of':             'of',
  'label.by':             'by',
  'label.on':             'on',
  'label.at':             'at',
  'label.for':            'for',
  'label.from':           'from',
  'label.to':             'to',
  'label.records':        'records',
  'label.page':           'Page',
  'label.showing':        'Showing',
  'label.searchPlaceholder': 'Search…',
  'label.noResults':      'No results found',

  // Status
  'status.pending':       'Pending',
  'status.inProgress':    'In Progress',
  'status.completed':     'Completed',
  'status.cancelled':     'Cancelled',
  'status.paid':          'Paid',
  'status.unpaid':        'Unpaid',
  'status.active':        'Active',
  'status.inactive':      'Inactive',
  'status.online':        'Online',
  'status.offline':       'Offline',
  'status.syncing':       'Syncing',
  'status.synced':        'Synced',
  'status.failed':        'Failed',
  'status.success':       'Success',

  // Patient
  'patient.title':        'Patients',
  'patient.list':         'Patient List',
  'patient.register':     'Register Patient',
  'patient.details':      'Patient Details',
  'patient.fullName':     'Full Name',
  'patient.gender':       'Gender',
  'patient.age':          'Age',
  'patient.ageUnit':      'Age Unit',
  'patient.phone':        'Phone',
  'patient.address':      'Address',
  'patient.dob':          'Date of Birth',
  'patient.patientId':    'Patient ID',
  'patient.registeredAt': 'Registered',
  'patient.male':         'Male',
  'patient.female':       'Female',
  'patient.other':        'Other',
  'patient.years':        'Years',
  'patient.months':       'Months',
  'patient.days':         'Days',
  'patient.search':       'Search patients…',
  'patient.noPatients':   'No patients found',
  'patient.deleteConfirm': 'Delete Patient',
  'patient.deleteTitle':  'Delete Patient',
  'patient.deleteDesc':   'This will permanently delete the patient and all associated records. This action cannot be undone.',
  'patient.editTitle':    'Edit Patient',
  'patient.newPatient':   'New Patient',
  'patient.registeredSuccess': 'Patient registered successfully',
  'patient.updatedSuccess': 'Patient updated successfully',
  'patient.deletedSuccess': 'Patient deleted successfully',
  'patient.nameRequired': 'Patient full name is required',
  'patient.invalidAge':   'Please enter a valid age',

  // Test / Order
  'test.title':           'Test Orders',
  'test.orderTests':      'Order Tests',
  'test.catalog':         'Test Catalog',
  'test.testName':        'Test Name',
  'test.category':        'Category',
  'test.price':           'Price',
  'test.unit':            'Unit',
  'test.referenceRange':  'Reference Range',
  'test.selectPatient':   'Select Patient',
  'test.selectTests':     'Select Tests',
  'test.selectedTests':   'Selected Tests',
  'test.noTestsSelected': 'No tests selected',
  'test.placeOrder':      'Place Order',
  'test.orderSuccess':    'Test order placed successfully',
  'test.searchTests':     'Search tests…',
  'test.noTestsFound':    'No tests found',
  'test.addTest':         'Add Test Type',
  'test.editTest':        'Edit Test Type',
  'test.deleteTest':      'Delete Test Type',
  'test.testAdded':       'Test type added',
  'test.testUpdated':     'Test type updated',
  'test.testDeleted':     'Test type deleted',
  'test.isActive':        'Active',
  'test.description':     'Description',

  // Results
  'result.title':         'Test Results',
  'result.enterResult':   'Enter Result',
  'result.resultValue':   'Result Value',
  'result.resultNotes':   'Notes',
  'result.saveResult':    'Save Result',
  'result.resultSaved':   'Result saved',
  'result.deleteResult':  'Delete Result',
  'result.resultDeleted': 'Result deleted',
  'result.newResults':    'New Results',
  'result.pendingResults': 'Pending Results',
  'result.completedAt':   'Completed At',
  'result.orderedAt':     'Ordered At',
  'result.noResults':     'No results found',
  'result.allResults':    'All Results',
  'result.readyToPrint':  'Ready to Print',
  'result.printReport':   'Print Report',

  // Billing
  'billing.title':        'Billing',
  'billing.billNumber':   'Bill Number',
  'billing.totalAmount':  'Total Amount',
  'billing.paymentStatus': 'Payment Status',
  'billing.paymentMethod': 'Payment Method',
  'billing.markPaid':     'Mark as Paid',
  'billing.markUnpaid':   'Mark as Unpaid',
  'billing.viewReceipt':  'View Receipt',
  'billing.editBill':     'Edit Bill',
  'billing.deleteBill':   'Delete Bill',
  'billing.billUpdated':  'Bill updated',
  'billing.billDeleted':  'Bill deleted',
  'billing.cash':         'Cash',
  'billing.mpesa':        'M-Pesa',
  'billing.insurance':    'Insurance',
  'billing.bank':         'Bank Transfer',
  'billing.noBills':      'No bills found',

  // Payments
  'payment.title':        'Other Payments',
  'payment.payerName':    'Payer Name',
  'payment.serviceType':  'Service Type',
  'payment.paymentDate':  'Payment Date',
  'payment.paymentMethod': 'Payment Method',
  'payment.addPayment':   'Add Payment',
  'payment.editPayment':  'Edit Payment',
  'payment.deletePayment': 'Delete Payment',
  'payment.paymentAdded': 'Payment added',
  'payment.paymentUpdated': 'Payment updated',
  'payment.paymentDeleted': 'Payment deleted',
  'payment.noPayments':   'No payments found',

  // Expenses
  'expense.title':        'Expenses',
  'expense.expenseDate':  'Expense Date',
  'expense.amount':       'Amount',
  'expense.category':     'Category',
  'expense.description':  'Description',
  'expense.addExpense':   'Add Expense',
  'expense.editExpense':  'Edit Expense',
  'expense.deleteExpense': 'Delete Expense',
  'expense.expenseAdded': 'Expense added',
  'expense.expenseUpdated': 'Expense updated',
  'expense.expenseDeleted': 'Expense deleted',
  'expense.noExpenses':   'No expenses found',
  'expense.reagents':     'Reagents & Supplies',
  'expense.equipment':    'Equipment',
  'expense.maintenance':  'Maintenance & Repairs',
  'expense.utilities':    'Utilities',
  'expense.salaries':     'Salaries & Wages',
  'expense.rent':         'Rent',
  'expense.transport':    'Transport',
  'expense.stationery':   'Stationery & Office',
  'expense.miscellaneous': 'Miscellaneous',

  // Dashboard
  'dashboard.title':      'Dashboard',
  'dashboard.welcome':    'Welcome back',
  'dashboard.totalPatients': 'Total Patients',
  'dashboard.todayPatients': "Today's Patients",
  'dashboard.pendingTests': 'Pending Tests',
  'dashboard.completedTests': 'Completed Tests',
  'dashboard.totalRevenue': 'Total Revenue',
  'dashboard.totalExpenses': 'Total Expenses',
  'dashboard.netProfit':  'Net Profit',
  'dashboard.recentPatients': 'Recent Patients',
  'dashboard.monthlyOverview': 'Monthly Overview',
  'dashboard.revenue':    'Revenue',
  'dashboard.expenses':   'Expenses',
  'dashboard.profit':     'Profit',
  'dashboard.viewAll':    'View All',
  'dashboard.noRecentPatients': 'No recent patients',
  'dashboard.quickActions': 'Quick Actions',
  'dashboard.registerPatient': 'Register Patient',
  'dashboard.orderTest':  'Order Test',
  'dashboard.enterResult': 'Enter Result',
  'dashboard.viewBilling': 'View Billing',

  // Reports / Analytics
  'report.title':         'Reports',
  'report.generate':      'Generate Report',
  'report.patientReport': 'Patient Report',
  'report.labReport':     'Lab Report',
  'report.dateFrom':      'Date From',
  'report.dateTo':        'Date To',
  'report.selectPatient': 'Select Patient',
  'report.noReport':      'No report generated yet',
  'report.analytics':     'Analytics',
  'report.bulkReports':   'Bulk Reports',

  // User Management
  'user.title':           'User Management',
  'user.username':        'Username',
  'user.fullName':        'Full Name',
  'user.email':           'Email',
  'user.role':            'Role',
  'user.password':        'Password',
  'user.newPassword':     'New Password',
  'user.confirmPassword': 'Confirm Password',
  'user.currentPassword': 'Current Password',
  'user.addUser':         'Add User',
  'user.editUser':        'Edit User',
  'user.deleteUser':      'Delete User',
  'user.userAdded':       'User added successfully',
  'user.userUpdated':     'User updated successfully',
  'user.userDeleted':     'User deleted successfully',
  'user.noUsers':         'No users found',
  'user.admin':           'Administrator',
  'user.technician':      'Technician',
  'user.receptionist':    'Receptionist',
  'user.viewer':          'Viewer',
  'user.changePassword':  'Change Password',
  'user.passwordChanged': 'Password changed successfully',
  'user.passwordMismatch': 'Passwords do not match',
  'user.passwordTooShort': 'Password must be at least 6 characters',

  // Staff / Technicians
  'staff.title':            'Technicians',
  'staff.subtitle':         'Manage lab staff, roles and assignments',
  'staff.search':           'Search by name, reg#, phone or department…',
  'staff.add':              'Add Technician',
  'staff.edit':             'Edit Technician',
  'staff.fullName':         'Full Name',
  'staff.registrationNumber': 'Registration Number',
  'staff.licenseNumber':    'License Number',
  'staff.phone':            'Phone',
  'staff.email':            'Email',
  'staff.role':             'Role',
  'staff.status':           'Status',
  'staff.department':       'Department',
  'staff.selectDept':       'Select department',
  'staff.notes':            'Notes',
  'staff.nameRequired':     'Full name is required',
  'staff.updated':          'Technician updated successfully',
  'staff.added':            'Technician added successfully',
  'staff.saveFailed':       'Failed to save technician',
  'staff.duplicateReg':     'Registration number already exists',
  'staff.deleted':          'Technician deleted successfully',
  'staff.deleteFailed':     'Failed to delete technician',
  'staff.confirmDelete':    'Delete technician?',
  'staff.deleteDesc':       'This will permanently remove',
  'staff.empty':            'No technicians added yet. Click Add to register staff.',
  'staff.noSearch':         'No technicians match your search',
  'staff.loadFailed':       'Failed to load technicians',

  // Branches
  'branch.title':               'Branch Management',
  'branch.subtitle':            'Manage laboratory branches and locations',
  'branch.search':              'Search branches…',
  'branch.add':                 'Add Branch',
  'branch.edit':                'Edit Branch',
  'branch.name':                'Branch Name',
  'branch.code':                'Branch Code',
  'branch.address':             'Address',
  'branch.phone':               'Phone',
  'branch.email':               'Email',
  'branch.manager':             'Branch Manager',
  'branch.status':              'Status',
  'branch.active':              'Active',
  'branch.inactive':            'Inactive',
  'branch.total':               'Total Branches',
  'branch.created':             'Created',
  'branch.nameRequired':        'Branch name is required',
  'branch.codeRequired':        'Branch code is required',
  'branch.duplicateCode':       'Branch code already exists',
  'branch.added':               'Branch added successfully',
  'branch.updated':             'Branch updated successfully',
  'branch.activated':           'Branch activated',
  'branch.deactivated':         'Branch deactivated',
  'branch.activate':            'Activate',
  'branch.deactivate':          'Deactivate',
  'branch.confirmActivate':     'Activate this branch?',
  'branch.confirmDeactivate':   'Deactivate this branch?',
  'branch.activateDesc':        'will be marked active and accessible to staff.',
  'branch.deactivateDesc':      'will be hidden from forms and new records.',
  'branch.cannotDeactivateMain': 'Main branch cannot be deactivated',
  'branch.saveFailed':          'Failed to save branch',
  'branch.loadFailed':          'Failed to load branches',
  'branch.empty':               'No branches found. Click Add Branch to create one.',
  'branch.noSearch':            'No branches match your search',
  'branch.selectBranch':        'Select branch',
  'branch.allBranches':         'All Branches',

  // Settings
  'settings.title':       'Settings',
  'settings.subtitle':    'Manage your account and lab preferences',
  'settings.accountInfo': 'Account Information',
  'settings.personalInfo': 'Personal Settings',
  'settings.systemInfo':  'System Information',
  'settings.systemSection': 'System Settings',
  'settings.personalSection': 'Personal',
  'settings.language':    'Language',
  'settings.languageLabel': 'Display Language',
  'settings.languageSubtitle': 'Choose your preferred language for the system interface',
  'settings.selectLanguage': 'Select Language',
  'settings.langEn':      'English',
  'settings.langSw':      'Kiswahili',
  'settings.languageSaved': 'Language saved',
  'settings.protection':  'Application Protection',
  'settings.protectionOn': 'System is Protected',
  'settings.protectionOff': 'System is Unprotected',
  'settings.protectionDesc': 'Non-admin users cannot modify system configuration.',
  'settings.backup':      'Local Backup',
  'settings.backupNow':   'Backup Now',
  'settings.recentBackups': 'Recent Backups',
  'settings.noBackups':   'No backups yet',
  'settings.signature':   'Technician Signature',
  'settings.version':     'Version',
  'settings.system':      'System',
  'settings.copyright':   '© Year',
  'settings.backupRestricted': 'Backup & Data Export',
  'settings.adminOnly':   'Backup operations are restricted to Administrators only.',

  // Auth
  'auth.signIn':          'Sign In',
  'auth.signingIn':       'Signing in…',
  'auth.signOut':         'Sign Out',
  'auth.username':        'Username',
  'auth.password':        'Password',
  'auth.usernamePlaceholder': 'Enter username',
  'auth.passwordPlaceholder': 'Enter password',
  'auth.agreeTerms':      'I agree to the',
  'auth.userAgreement':   'User Agreement',
  'auth.privacyPolicy':   'Privacy Policy',
  'auth.contactAdmin':    'Contact administrator to create an account',
  'auth.invalidCredentials': 'Invalid username or password',
  'auth.acceptTerms':     'Please accept the User Agreement and Privacy Policy',
  'auth.enterCredentials': 'Please enter username and password',
  'auth.loginSuccess':    'Login successful',
  'auth.logoutSuccess':   'Signed out successfully',
  'auth.credentials':     'Enter your credentials to access the system',

  // Offline
  'offline.offline':      'Offline',
  'offline.online':       'Online',
  'offline.syncing':      'Syncing…',
  'offline.pendingSync':  'pending sync',
  'offline.syncNow':      'Sync Now',
  'offline.offlineMode':  'Offline Mode',
  'offline.dataWillSync': 'Data will sync when online',

  // Protection
  'protection.protected':   'Protected',
  'protection.unprotected': 'Unprotected',
  'protection.modeOn':      'Protected Mode: On',
  'protection.modeOff':     'Protected Mode: Off',

  // Access denied
  'access.denied':        'Access Denied',
  'access.noPermission':  "You don't have permission to access this page.",
  'access.contactAdmin':  'Contact your administrator to request access.',
  'access.goBack':        'Go Back',
  'access.goHome':        'Go to Home',

  // System Integrity
  'integrity.title':      'System Integrity',
  'integrity.subtitle':   'Monitor system health, manage restore points, and review module protection',
  'integrity.runCheck':   'Run Check Now',
  'integrity.checking':   'Checking…',
  'integrity.passed':     'passed',
  'integrity.failed':     'failed',
  'integrity.restorePoints': 'Restore Points',
  'integrity.createPoint': 'Create Restore Point',
  'integrity.noPoints':   'No restore points saved',
  'integrity.restoreFrom': 'Restore from this point?',
  'integrity.deletePoint': 'Delete restore point?',
  'integrity.moduleLock': 'Module Protection Matrix',
  'integrity.healthy':    'Healthy',
  'integrity.systemHealth': 'System Health',
  'integrity.lastChecked': 'Last checked',

  // Backup
  'backup.title':         'Backup Center',
  'backup.localBackup':   'Local Backup',
  'backup.cloudBackup':   'Cloud Backup',
  'backup.backupNow':     'Backup Now',
  'backup.restore':       'Restore',
  'backup.history':       'Backup History',
  'backup.encrypted':     'Encrypted',
  'backup.format':        'Format',
  'backup.size':          'Size',
  'backup.noHistory':     'No backups yet',

  // Confirmations
  'confirm.deleteTitle':  'Delete',
  'confirm.deleteDesc':   'This action cannot be undone.',
  'confirm.areYouSure':   'Are you sure?',
  'confirm.undone':       'This cannot be undone.',
  'confirm.proceed':      'Proceed',

  // Auth
  'auth.welcomeBack':     'Welcome back',

  // Actions (extended)
  'action.new':           'New',
  'action.update':        'Update',
  'action.saveChanges':   'Save Changes',
  'action.searching':     'Searching…',
  'action.creating':      'Creating…',
  'action.checking':      'Checking…',
  'action.deleteAll':     'Delete All',
  'action.deletePermanently': 'Delete Permanently',
  'action.goBack':        'Go Back',
  'action.goHome':        'Go to My Home',
  'action.restoreNow':    'Restore Now',
  'action.viewAll':       'View All',
  'action.viewReport':    'View Report',

  // Labels (generic)
  'label.allStatus':      'All Status',
  'label.amountTZS':      'Amount (TZS)',
  'label.fillRequired':   'Please fill all required fields',
  'label.latency':        'Latency',
  'label.module':         'Module',
  'label.patient':        'Patient',
  'label.route':          'Route',
  'label.table':          'Table',
  'label.tryDifferentSearch': 'Try a different search term',
  'label.unknownError':   'Unknown error',

  // Status badges

  // Patient (extended)
  'patient.totalPatients':    'total patients',
  'patient.registerNew':      'Register Patient',
  'patient.createRecord':     'Create new patient record',
  'patient.fillInfo':         'Fill in patient information',
  'patient.information':      'Patient Information',
  'patient.records':          'Patient Records',
  'patient.searchPlaceholder': 'Search by name, phone or patient ID…',
  'patient.notFound':         'No patients found',
  'patient.notFoundDetail':   'Patient not found',
  'patient.id':               'Patient ID',
  'patient.fullNamePlaceholder': 'Enter patient full name',
  'patient.fullNameRequired': 'Full name is required',
  'patient.phonePlaceholder': 'Phone number',
  'patient.selectGender':     'Select gender',
  'patient.addressPlaceholder': 'Street, ward, district…',
  'patient.registered':       'Patient registered',
  'patient.saved':            'Patient saved',
  'patient.savedOffline':     'Patient saved offline. Will sync when online.',
  'patient.updated':          'Patient updated successfully',
  'patient.deleted':          'Patient deleted',
  'patient.saveFailed':       'Failed to save patient',
  'patient.loadFailed':       'Failed to load patient details',
  'patient.deleteFailed':     'Failed to delete patient',
  'patient.edit':             'Edit Patient',
  'patient.testOrders':       'Test Orders',
  'patient.noTests':          'No tests ordered yet',
  'patient.deleteButton':     'Delete Patient',

  // Orders (extended)
  'order.subtitle':       'Select patient and tests to order',
  'order.searchTests':    'Search tests…',
  'order.selectPatient':  'Please select a patient',
  'order.selectTest':     'Please select at least one test',
  'order.failed':         'Failed to place order',
  'order.new':            'New Order',
  'order.deleted':        'Test order deleted permanently',
  'order.deleteOrder':    'Delete test order',
  'order.deleteTitle':    'Delete Test Order?',

  // Results (extended)
  'result.subtitle':          'Enter and manage test results for all patients',
  'result.searchPlaceholder': 'Search by patient name, patient ID or test name…',
  'result.enterValue':        'Please enter a result value',
  'result.saved':             'Result saved — notification sent to Reception',
  'result.cleared':           'Result cleared — test returned to Pending',
  'result.noMatch':           'No results match your search',
  'result.noOrders':          'No test orders found',
  'result.edit':              'Edit result',
  'result.enter':             'Enter result',
  'result.clear':             'Clear result',
  'result.save':              'Save Result',
  'result.resultDate':        'Result date',
  'result.orderDate':         'Order date',
  'result.newSubtitle':       'Automatic notifications for completed test results',
  'result.noNew':             'No new results',
  'result.noViewed':          'No viewed results yet',
  'result.newHint':           'New results will appear here when technicians save them',
  'result.viewed':            'Viewed Results',
  'result.viewedHistory':     'Viewed Results History',
  'result.deleteAllTitle':    'Delete All Results?',
  'result.notificationDeleted':   'Notification deleted',
  'result.notificationsDeleted':  'Notification(s) deleted',
  'result.nothingToDelete':   'Nothing to delete',
  'result.enterResults':      'Enter Results',

  // Billing (extended)
  'billing.loadFailed':       'Failed to load bills',
  'billing.updated':          'Bill updated successfully',
  'billing.updateFailed':     'Failed to update bill',
  'billing.deleted':          'Bill deleted',
  'billing.deleteFailed':     'Failed to delete bill',
  'billing.searchPlaceholder': 'Search bill number or patient…',
  'billing.billsAndReceipts': 'Bills & Receipts',
  'billing.billNo':           'Bill No.',
  'billing.deleteTitle':      'Delete Bill?',
  'billing.deleteButton':     'Delete Bill',

  // Expenses (extended)
  'expense.loadFailed':       'Failed to load expenses',
  'expense.updated':          'Expense updated',
  'expense.recorded':         'Expense recorded',
  'expense.saveFailed':       'Failed to save expense',
  'expense.deleted':          'Expense deleted',
  'expense.deleteFailed':     'Failed to delete expense',
  'expense.add':              'Add Expense',
  'expense.edit':             'Edit Expense',
  'expense.records':          'Expense Records',
  'expense.searchPlaceholder': 'Search category or description…',
  'expense.allCategories':    'All Categories',
  'expense.descriptionPlaceholder': 'Brief description of expense',
  'expense.notes':            'Notes (optional)',
  'expense.notesPlaceholder': 'Additional notes…',
  'expense.selectCategory':   'Select category…',
  'expense.deleteTitle':      'Delete Expense?',
  'expense.deleteConfirm':    'This will permanently delete this expense record. This action cannot be undone.',
  'expense.deleteButton':     'Delete Expense',

  // Other Payments (extended)
  'payment.loadFailed':       'Failed to load payments',
  'payment.updated':          'Payment updated',
  'payment.recorded':         'Payment recorded',
  'payment.saveFailed':       'Failed to save payment',
  'payment.deleted':          'Payment deleted',
  'payment.deleteFailed':     'Failed to delete payment',
  'payment.add':              'Add Payment',
  'payment.edit':             'Edit Payment',
  'payment.records':          'Payment Records',
  'payment.searchPlaceholder': 'Search payer name or service…',
  'payment.addFirst':         'Add First Payment',
  'payment.deleteTitle':      'Delete Payment?',
  'payment.deleteConfirm':    'This will permanently delete this payment record. This action cannot be undone.',
  'payment.deleteButton':     'Delete Payment',

  // Test Types (extended)
  'testType.loadFailed':      'Failed to load test catalog',
  'testType.nameRequired':    'Test name is required',
  'testType.priceRequired':   'Valid price is required',
  'testType.updated':         'Test updated',
  'testType.added':           'Test added',
  'testType.saveFailed':      'Failed to save test',
  'testType.cannotDelete':    'Cannot delete: test has existing orders',
  'testType.deleted':         'Test deleted',
  'testType.deleteFailed':    'Failed to delete test',
  'testType.add':             'Add Test',
  'testType.addNew':          'Add New Test',
  'testType.edit':            'Edit Test',
  'testType.searchPlaceholder': 'Search tests or category…',
  'testType.name':            'Test Name',
  'testType.price':           'Price (TZS)',
  'testType.unit':            'Unit',
  'testType.refRange':        'Reference Range',
  'testType.description':     'Description',
  'testType.testsConfigured': 'tests configured',
  'testType.deleteTitle':     'Delete Test?',

  // Users (extended)
  'user.usernameRequired':    'Username is required',
  'user.usernameInvalid':     'Username: letters, digits, . and _ only',
  'user.passwordShort':       'Password must be at least 8 characters',
  'user.updated':             'User updated',
  'user.created':             'User created',
  'user.cannotDeleteSelf':    "You can't delete your own account",
  'user.deleted':             'User deleted',
  'user.deleteFailed':        'Failed to delete user',
  'user.systemUsers':         'system users',
  'user.addNewUser':          'Add New User',
  'user.updateUser':          'Update User',
  'user.createUser':          'Create User',
  'user.passwordPlaceholder': 'Min. 8 characters',
  'user.deleteTitle':         'Delete User?',

  // Roles
  'role.admin':               'Administrator',
  'role.adminDesc':           'Full access to all modules',
  'role.technician':          'Technician',
  'role.technicianDesc':      'Patients, tests, results & reports',
  'role.receptionist':        'Receptionist',
  'role.receptionistDesc':    'Registration, billing & payments only',
  'role.viewer':              'Viewer',
  'role.viewerDesc':          'Read-only patient reports',

  // Access Denied (extended)
  'access.yourRole':          'Your role is',

  // Dashboard (extended)
  'dashboard.registeredToday':    'Registered Today',
  'dashboard.testsCompleted':     'Tests Completed',
  'dashboard.pendingResults':     'Pending Results',
  'dashboard.awaitingEntry':      'Awaiting Entry',
  'dashboard.billingPayments':    'Billing & Payments',
  'dashboard.allExpenses':        'All Expenses',
  'dashboard.financialOverview':  'Financial Overview',
  'dashboard.revenueMinusExpenses': 'Revenue minus expenses',
  'dashboard.quickAccess':        'Quick Access',

  // System Integrity (extended)
  'integrity.check':              'Integrity Check',
  'integrity.checkPassed':        'Integrity check passed',
  'integrity.modulesHealthy':     'modules healthy',
  'integrity.checkFailed':        'Integrity check found issues',
  'integrity.moduleErrors':       'module(s) with errors',
  'integrity.checkError':         'Check failed',
  'integrity.pointCreated':       'Restore point created successfully',
  'integrity.pointCreateFailed':  'Failed to create restore point',
  'integrity.restored':           'Restored',
  'integrity.recordsFrom':        'records from',
  'integrity.issuesDuringRestore': 'issue(s) during restore',
  'integrity.restoreFailed':      'Restore failed',
  'integrity.pointDeleted':       'Restore point deleted',
  'integrity.pointDownloaded':    'Restore point downloaded as .ilz file',
  'integrity.downloadFailed':     'Download failed',
  'integrity.pointsDesc':         'Encrypted snapshots of all system data. Auto-created before major operations. Max 5 — oldest evicted automatically.',
  'integrity.restoring':          'Restoring…',
  'integrity.noPointsSaved':      'No restore points saved',
  'integrity.pointsHint':         'Create one manually, or they are auto-created before major operations.',
  'integrity.downloadIlz':        'Download as .ilz',
  'integrity.restoreTitle':       'Restore from this point',
  'integrity.moduleMatrix':       'Module Protection Matrix',
  'integrity.moduleMatrixDesc':   'All system modules and their access tier. Protected modules enforce role-based lock automatically.',
  'integrity.accessTier':         'Access Tier',
  'integrity.adminOnly':          'Admin Only',
  'integrity.adminTech':          'Admin + Tech',
  'integrity.allRoles':           'All Roles',
  'integrity.locked':             'Locked',
  'integrity.open':               'Open',
  'integrity.lockedDesc':         'Locked — restricted by role',
  'integrity.openDesc':           'Open — accessible to multiple roles',
  'integrity.adminConfigNote':    'System config within open pages is still Admin-only',
  'integrity.howItWorks':         'How System Integrity Protection Works',
  'integrity.restoreConfirmTitle': 'Restore from this point?',
  'integrity.deletePointTitle':   'Delete restore point?',
  'integrity.deletePointConfirm': 'This will permanently delete the restore point. This cannot be undone.',
};

// ── Kiswahili dictionary ──────────────────────────────────────────────────
const sw: TranslationDict = {
  // Navigation
  'nav.dashboard':        'Dashibodi',
  'nav.patients':         'Wagonjwa',
  'nav.orderTests':       'Agiza Vipimo',
  'nav.results':          'Matokeo',
  'nav.newResults':       'Matokeo Mapya',
  'nav.pendingResults':   'Matokeo Yanayosubiri',
  'nav.reports':          'Ripoti',
  'nav.analytics':        'Uchambuzi',
  'nav.bulkReports':      'Ripoti za Wingi',
  'nav.billing':          'Bili',
  'nav.payments':         'Malipo',
  'nav.expenses':         'Matumizi',
  'nav.expenseReports':   'Ripoti za Matumizi',
  'nav.patientRegister':  'Daftar ya Wagonjwa',
  'nav.testCatalog':      'Orodha ya Vipimo',
  'nav.otherPayments':    'Malipo Mengine',
  'nav.testTypes':        'Orodha ya Vipimo',
  'nav.branches':         'Matawi',
  'nav.userManagement':   'Usimamizi wa Watumiaji',
  'nav.technicians':      'Wataalamu wa Maabara',
  'nav.backupCenter':     'Kituo cha Hifadhi',
  'nav.systemIntegrity':  'Uadilifu wa Mfumo',
  'nav.syncLog':          'Kumbukumbu ya Sync',
  'nav.notifications':    'Kituo cha Arifa',
  'nav.notificationSettings': 'Mipangilio ya Arifa',
  'nav.settings':         'Mipangilio',
  'nav.labSettings':      'Mipangilio ya Maabara',
  'nav.drugDispensing':   'Dawa na Kipimo',
  'nav.drugSales':        'Mauzo ya Dawa',
  'nav.drugSalesReport':  'Ripoti ya Mauzo ya Dawa',
  'nav.monthlyFinancial': 'Uchambuzi wa Kila Mwezi',
  'nav.revenueAudit':            'Ukaguzi wa Mapato',
  'nav.revenueDashboard':        'Dashibodi ya Mapato',
  'nav.patientFinancialReports': 'Ripoti za Fedha za Mgonjwa',
  'nav.inventory':        'Hifadhi ya Vifaa',
  'nav.stockMovements':   'Harakati za Hifadhi',
  'nav.logout':           'Toka',

  // Common actions
  'action.save':          'Hifadhi',
  'action.cancel':        'Ghairi',
  'action.delete':        'Futa',
  'action.edit':          'Hariri',
  'action.add':           'Ongeza',
  'action.search':        'Tafuta',
  'action.close':         'Funga',
  'action.submit':        'Wasilisha',
  'action.view':          'Angalia',
  'action.print':         'Chapisha',
  'action.download':      'Pakua',
  'action.upload':        'Pakia',
  'action.refresh':       'Onyesha Upya',
  'action.back':          'Rudi',
  'action.confirm':       'Thibitisha',
  'action.restore':       'Rejesha',
  'action.create':        'Tengeneza',
  'action.export':        'Hamisha',
  'action.import':        'Ingiza',
  'action.filter':        'Chagua',
  'action.clear':         'Futa Utafutaji',
  'action.apply':         'Tekeleza',
  'action.run':           'Endesha',
  'action.generate':      'Tengeneza',
  'action.send':          'Tuma',
  'action.connect':       'Unganisha',
  'action.disconnect':    'Tenganisha',
  'action.enable':        'Washa',
  'action.disable':       'Zima',
  'action.toggle':        'Badilisha',
  'action.loading':       'Inapakia…',
  'action.saving':        'Inahifadhi…',
  'action.deleting':      'Inafuta…',

  // Common labels
  'label.yes':            'Ndio',
  'label.no':             'Hapana',
  'label.all':            'Zote',
  'label.none':           'Hakuna',
  'label.name':           'Jina',
  'label.date':           'Tarehe',
  'label.time':           'Muda',
  'label.status':         'Hali',
  'label.type':           'Aina',
  'label.amount':         'Kiasi',
  'label.total':          'Jumla',
  'label.notes':          'Maelezo',
  'label.description':    'Maelezo',
  'label.category':       'Aina',
  'label.actions':        'Vitendo',
  'label.id':             'Nambari',
  'label.number':         'Nambari',
  'label.details':        'Maelezo',
  'label.info':           'Taarifa',
  'label.optional':       'Si lazima',
  'label.required':       'Lazima',
  'label.noData':         'Hakuna data',
  'label.loading':        'Inapakia…',
  'label.error':          'Hitilafu',
  'label.success':        'Mafanikio',
  'label.warning':        'Onyo',
  'label.or':             'au',
  'label.and':            'na',
  'label.of':             'ya',
  'label.by':             'na',
  'label.on':             'tarehe',
  'label.at':             'saa',
  'label.for':            'kwa',
  'label.from':           'kutoka',
  'label.to':             'hadi',
  'label.records':        'rekodi',
  'label.page':           'Ukurasa',
  'label.showing':        'Inaonyesha',
  'label.searchPlaceholder': 'Tafuta…',
  'label.noResults':      'Hakuna matokeo',

  // Status
  'status.pending':       'Inasubiri',
  'status.inProgress':    'Inaendelea',
  'status.completed':     'Imekamilika',
  'status.cancelled':     'Imefutwa',
  'status.paid':          'Imelipwa',
  'status.unpaid':        'Haijalipiwa',
  'status.active':        'Inatumika',
  'status.inactive':      'Haitumiki',
  'status.online':        'Mtandaoni',
  'status.offline':       'Nje ya Mtandao',
  'status.syncing':       'Inasawazisha',
  'status.synced':        'Imesawazishwa',
  'status.failed':        'Imeshindwa',
  'status.success':       'Imefanikiwa',

  // Patient
  'patient.title':        'Wagonjwa',
  'patient.list':         'Orodha ya Wagonjwa',
  'patient.register':     'Sajili Mgonjwa',
  'patient.details':      'Maelezo ya Mgonjwa',
  'patient.fullName':     'Jina Kamili',
  'patient.gender':       'Jinsia',
  'patient.age':          'Umri',
  'patient.ageUnit':      'Kipimo cha Umri',
  'patient.phone':        'Simu',
  'patient.address':      'Anwani',
  'patient.dob':          'Tarehe ya Kuzaliwa',
  'patient.patientId':    'Nambari ya Mgonjwa',
  'patient.registeredAt': 'Alisajiliwa',
  'patient.male':         'Mwanaume',
  'patient.female':       'Mwanamke',
  'patient.other':        'Nyingine',
  'patient.years':        'Miaka',
  'patient.months':       'Miezi',
  'patient.days':         'Siku',
  'patient.search':       'Tafuta wagonjwa…',
  'patient.noPatients':   'Hakuna wagonjwa',
  'patient.deleteConfirm': 'Futa Mgonjwa',
  'patient.deleteTitle':  'Futa Mgonjwa',
  'patient.deleteDesc':   'Hii itafuta kabisa mgonjwa na rekodi zake zote. Kitendo hiki hakiwezi kutenduliwa.',
  'patient.editTitle':    'Hariri Mgonjwa',
  'patient.newPatient':   'Mgonjwa Mpya',
  'patient.registeredSuccess': 'Mgonjwa amesajiliwa',
  'patient.updatedSuccess': 'Taarifa za mgonjwa zimehifadhiwa',
  'patient.deletedSuccess': 'Mgonjwa amefutwa',
  'patient.nameRequired': 'Jina kamili la mgonjwa linahitajika',
  'patient.invalidAge':   'Tafadhali weka umri sahihi',

  // Test / Order
  'test.title':           'Maagizo ya Vipimo',
  'test.orderTests':      'Agiza Vipimo',
  'test.catalog':         'Orodha ya Vipimo',
  'test.testName':        'Jina la Kipimo',
  'test.category':        'Aina',
  'test.price':           'Bei',
  'test.unit':            'Kitengo',
  'test.referenceRange':  'Kiwango cha Kawaida',
  'test.selectPatient':   'Chagua Mgonjwa',
  'test.selectTests':     'Chagua Vipimo',
  'test.selectedTests':   'Vipimo Vilivyochaguliwa',
  'test.noTestsSelected': 'Hakuna vipimo vilivyochaguliwa',
  'test.placeOrder':      'Tuma Agizo',
  'test.orderSuccess':    'Agizo la kipimo limetumwa',
  'test.searchTests':     'Tafuta vipimo…',
  'test.noTestsFound':    'Hakuna vipimo',
  'test.addTest':         'Ongeza Aina ya Kipimo',
  'test.editTest':        'Hariri Aina ya Kipimo',
  'test.deleteTest':      'Futa Aina ya Kipimo',
  'test.testAdded':       'Aina ya kipimo imeongezwa',
  'test.testUpdated':     'Aina ya kipimo imehifadhiwa',
  'test.testDeleted':     'Aina ya kipimo imefutwa',
  'test.isActive':        'Inatumika',
  'test.description':     'Maelezo',

  // Results
  'result.title':         'Matokeo ya Vipimo',
  'result.enterResult':   'Weka Matokeo',
  'result.resultValue':   'Thamani ya Matokeo',
  'result.resultNotes':   'Maelezo',
  'result.saveResult':    'Hifadhi Matokeo',
  'result.resultSaved':   'Matokeo yamehifadhiwa',
  'result.deleteResult':  'Futa Matokeo',
  'result.resultDeleted': 'Matokeo yamefutwa',
  'result.newResults':    'Matokeo Mapya',
  'result.pendingResults': 'Matokeo Yanayosubiri',
  'result.completedAt':   'Ilikamilika',
  'result.orderedAt':     'Iliagizwa',
  'result.noResults':     'Hakuna matokeo',
  'result.allResults':    'Matokeo Yote',
  'result.readyToPrint':  'Tayari Kuchapishwa',
  'result.printReport':   'Chapisha Ripoti',

  // Billing
  'billing.title':        'Bili',
  'billing.billNumber':   'Nambari ya Bili',
  'billing.totalAmount':  'Jumla ya Malipo',
  'billing.paymentStatus': 'Hali ya Malipo',
  'billing.paymentMethod': 'Njia ya Malipo',
  'billing.markPaid':     'Weka kama Imelipwa',
  'billing.markUnpaid':   'Weka kama Haijalipiwa',
  'billing.viewReceipt':  'Angalia Risiti',
  'billing.editBill':     'Hariri Bili',
  'billing.deleteBill':   'Futa Bili',
  'billing.billUpdated':  'Bili imehifadhiwa',
  'billing.billDeleted':  'Bili imefutwa',
  'billing.cash':         'Taslimu',
  'billing.mpesa':        'M-Pesa',
  'billing.insurance':    'Bima',
  'billing.bank':         'Benki',
  'billing.noBills':      'Hakuna bili',

  // Payments
  'payment.title':        'Malipo Mengine',
  'payment.payerName':    'Jina la Mlipaji',
  'payment.serviceType':  'Aina ya Huduma',
  'payment.paymentDate':  'Tarehe ya Malipo',
  'payment.paymentMethod': 'Njia ya Malipo',
  'payment.addPayment':   'Ongeza Malipo',
  'payment.editPayment':  'Hariri Malipo',
  'payment.deletePayment': 'Futa Malipo',
  'payment.paymentAdded': 'Malipo yameongezwa',
  'payment.paymentUpdated': 'Malipo yamehifadhiwa',
  'payment.paymentDeleted': 'Malipo yamefutwa',
  'payment.noPayments':   'Hakuna malipo',

  // Expenses
  'expense.title':        'Matumizi',
  'expense.expenseDate':  'Tarehe ya Matumizi',
  'expense.amount':       'Kiasi',
  'expense.category':     'Aina',
  'expense.description':  'Maelezo',
  'expense.addExpense':   'Ongeza Matumizi',
  'expense.editExpense':  'Hariri Matumizi',
  'expense.deleteExpense': 'Futa Matumizi',
  'expense.expenseAdded': 'Matumizi yameongezwa',
  'expense.expenseUpdated': 'Matumizi yamehifadhiwa',
  'expense.expenseDeleted': 'Matumizi yamefutwa',
  'expense.noExpenses':   'Hakuna matumizi',
  'expense.reagents':     'Vifaa vya Maabara',
  'expense.equipment':    'Vifaa/Zana',
  'expense.maintenance':  'Matengenezo',
  'expense.utilities':    'Huduma za Msingi',
  'expense.salaries':     'Mishahara',
  'expense.rent':         'Kodi',
  'expense.transport':    'Usafiri',
  'expense.stationery':   'Vifaa vya Ofisi',
  'expense.miscellaneous': 'Mengineyo',

  // Dashboard
  'dashboard.title':      'Dashibodi',
  'dashboard.welcome':    'Karibu tena',
  'dashboard.totalPatients': 'Jumla ya Wagonjwa',
  'dashboard.todayPatients': 'Wagonjwa wa Leo',
  'dashboard.pendingTests': 'Vipimo Vinavyosubiri',
  'dashboard.completedTests': 'Vipimo Vilivyokamilika',
  'dashboard.totalRevenue': 'Jumla ya Mapato',
  'dashboard.totalExpenses': 'Jumla ya Matumizi',
  'dashboard.netProfit':  'Faida Halisi',
  'dashboard.recentPatients': 'Wagonjwa wa Hivi Karibuni',
  'dashboard.monthlyOverview': 'Muhtasari wa Kila Mwezi',
  'dashboard.revenue':    'Mapato',
  'dashboard.expenses':   'Matumizi',
  'dashboard.profit':     'Faida',
  'dashboard.viewAll':    'Angalia Zote',
  'dashboard.noRecentPatients': 'Hakuna wagonjwa wa hivi karibuni',
  'dashboard.quickActions': 'Vitendo vya Haraka',
  'dashboard.registerPatient': 'Sajili Mgonjwa',
  'dashboard.orderTest':  'Agiza Kipimo',
  'dashboard.enterResult': 'Weka Matokeo',
  'dashboard.viewBilling': 'Angalia Bili',

  // Reports / Analytics
  'report.title':         'Ripoti',
  'report.generate':      'Tengeneza Ripoti',
  'report.patientReport': 'Ripoti ya Mgonjwa',
  'report.labReport':     'Ripoti ya Maabara',
  'report.dateFrom':      'Tarehe Kutoka',
  'report.dateTo':        'Tarehe Hadi',
  'report.selectPatient': 'Chagua Mgonjwa',
  'report.noReport':      'Hakuna ripoti iliyotengenezwa',
  'report.analytics':     'Uchambuzi',
  'report.bulkReports':   'Ripoti za Wingi',

  // User Management
  'user.title':           'Usimamizi wa Watumiaji',
  'user.username':        'Jina la Mtumiaji',
  'user.fullName':        'Jina Kamili',
  'user.email':           'Barua Pepe',
  'user.role':            'Nafasi',
  'user.password':        'Nywila',
  'user.newPassword':     'Nywila Mpya',
  'user.confirmPassword': 'Thibitisha Nywila',
  'user.currentPassword': 'Nywila ya Sasa',
  'user.addUser':         'Ongeza Mtumiaji',
  'user.editUser':        'Hariri Mtumiaji',
  'user.deleteUser':      'Futa Mtumiaji',
  'user.userAdded':       'Mtumiaji ameongezwa',
  'user.userUpdated':     'Taarifa za mtumiaji zimehifadhiwa',
  'user.userDeleted':     'Mtumiaji amefutwa',
  'user.noUsers':         'Hakuna watumiaji',
  'user.admin':           'Msimamizi',
  'user.technician':      'Mtaalamu wa Maabara',
  'user.receptionist':    'Karani wa Mapokezi',
  'user.viewer':          'Mtazamaji',
  'user.changePassword':  'Badilisha Nywila',
  'user.passwordChanged': 'Nywila imebadilishwa',
  'user.passwordMismatch': 'Nywila hazilingani',
  'user.passwordTooShort': 'Nywila lazima iwe na herufi 6 au zaidi',

  // Staff / Technicians
  'staff.title':            'Wataalamu wa Maabara',
  'staff.subtitle':         'Simamia wafanyakazi, nafasi na majukumu ya maabara',
  'staff.search':           'Tafuta kwa jina, namba ya usajili, simu au idara…',
  'staff.add':              'Ongeza Mtaalamu',
  'staff.edit':             'Hariri Mtaalamu',
  'staff.fullName':         'Jina Kamili',
  'staff.registrationNumber': 'Namba ya Usajili',
  'staff.licenseNumber':    'Namba ya Leseni',
  'staff.phone':            'Simu',
  'staff.email':            'Barua Pepe',
  'staff.role':             'Nafasi',
  'staff.status':           'Hali',
  'staff.department':       'Idara',
  'staff.selectDept':       'Chagua idara',
  'staff.notes':            'Maelezo',
  'staff.nameRequired':     'Jina kamili linahitajika',
  'staff.updated':          'Mtaalamu amehaririwa vizuri',
  'staff.added':            'Mtaalamu ameongezwa vizuri',
  'staff.saveFailed':       'Imeshindwa kuhifadhi mtaalamu',
  'staff.duplicateReg':     'Namba ya usajili tayari ipo',
  'staff.deleted':          'Mtaalamu amefutwa vizuri',
  'staff.deleteFailed':     'Imeshindwa kufuta mtaalamu',
  'staff.confirmDelete':    'Futa mtaalamu?',
  'staff.deleteDesc':       'Hii itaondoa kabisa',
  'staff.empty':            'Hakuna wataalamu waliowekwa bado. Bofya Ongeza kusajili wafanyakazi.',
  'staff.noSearch':         'Hakuna wataalamu wanaolingana na utafutaji wako',
  'staff.loadFailed':       'Imeshindwa kupakia wataalamu',

  // Branches
  'branch.title':               'Usimamizi wa Matawi',
  'branch.subtitle':            'Simamia matawi na maeneo ya maabara',
  'branch.search':              'Tafuta matawi…',
  'branch.add':                 'Ongeza Tawi',
  'branch.edit':                'Hariri Tawi',
  'branch.name':                'Jina la Tawi',
  'branch.code':                'Namba ya Tawi',
  'branch.address':             'Anwani',
  'branch.phone':               'Simu',
  'branch.email':               'Barua Pepe',
  'branch.manager':             'Meneja wa Tawi',
  'branch.status':              'Hali',
  'branch.active':              'Amilifu',
  'branch.inactive':            'Haifanyi kazi',
  'branch.total':               'Jumla ya Matawi',
  'branch.created':             'Iliundwa',
  'branch.nameRequired':        'Jina la tawi linahitajika',
  'branch.codeRequired':        'Namba ya tawi inahitajika',
  'branch.duplicateCode':       'Namba ya tawi tayari ipo',
  'branch.added':               'Tawi limeongezwa vizuri',
  'branch.updated':             'Tawi limehaririwa vizuri',
  'branch.activated':           'Tawi limewezeshwa',
  'branch.deactivated':         'Tawi limezimwa',
  'branch.activate':            'Wezesha',
  'branch.deactivate':          'Zima',
  'branch.confirmActivate':     'Wezesha tawi hili?',
  'branch.confirmDeactivate':   'Zima tawi hili?',
  'branch.activateDesc':        'litaonekana na kupatikana kwa wafanyakazi.',
  'branch.deactivateDesc':      'litafichwa kwenye fomu na rekodi mpya.',
  'branch.cannotDeactivateMain': 'Tawi kuu haliwezi kuzimwa',
  'branch.saveFailed':          'Imeshindwa kuhifadhi tawi',
  'branch.loadFailed':          'Imeshindwa kupakia matawi',
  'branch.empty':               'Hakuna matawi. Bofya Ongeza Tawi kuunda moja.',
  'branch.noSearch':            'Hakuna matawi yanayolingana na utafutaji wako',
  'branch.selectBranch':        'Chagua tawi',
  'branch.allBranches':         'Matawi Yote',

  // Settings
  'settings.title':       'Mipangilio',
  'settings.subtitle':    'Simamia akaunti yako na mapendeleo ya maabara',
  'settings.accountInfo': 'Taarifa za Akaunti',
  'settings.personalInfo': 'Mipangilio ya Kibinafsi',
  'settings.systemInfo':  'Taarifa za Mfumo',
  'settings.systemSection': 'Mipangilio ya Mfumo',
  'settings.personalSection': 'Kibinafsi',
  'settings.language':    'Lugha',
  'settings.languageLabel': 'Lugha ya Onyesho',
  'settings.languageSubtitle': 'Chagua lugha unayopendelea kwa mfumo',
  'settings.selectLanguage': 'Chagua Lugha',
  'settings.langEn':      'Kiingereza',
  'settings.langSw':      'Kiswahili',
  'settings.languageSaved': 'Lugha imehifadhiwa',
  'settings.protection':  'Ulinzi wa Programu',
  'settings.protectionOn': 'Mfumo Umehifadhiwa',
  'settings.protectionOff': 'Mfumo Hauhifadhiwa',
  'settings.protectionDesc': 'Watumiaji wasio wasimamizi hawawezi kubadilisha mipangilio ya mfumo.',
  'settings.backup':      'Hifadhi ya Ndani',
  'settings.backupNow':   'Hifadhi Sasa',
  'settings.recentBackups': 'Hifadhi za Hivi Karibuni',
  'settings.noBackups':   'Hakuna hifadhi bado',
  'settings.signature':   'Saini ya Mtaalamu',
  'settings.version':     'Toleo',
  'settings.system':      'Mfumo',
  'settings.copyright':   '© Mwaka',
  'settings.backupRestricted': 'Hifadhi na Usafirishaji wa Data',
  'settings.adminOnly':   'Uendeshaji wa hifadhi ni wa Wasimamizi pekee.',

  // Auth
  'auth.signIn':          'Ingia',
  'auth.signingIn':       'Inaingia…',
  'auth.signOut':         'Toka',
  'auth.username':        'Jina la Mtumiaji',
  'auth.password':        'Nywila',
  'auth.usernamePlaceholder': 'Weka jina la mtumiaji',
  'auth.passwordPlaceholder': 'Weka nywila',
  'auth.agreeTerms':      'Nakubali',
  'auth.userAgreement':   'Makubaliano ya Mtumiaji',
  'auth.privacyPolicy':   'Sera ya Faragha',
  'auth.contactAdmin':    'Wasiliana na msimamizi kuunda akaunti',
  'auth.invalidCredentials': 'Jina la mtumiaji au nywila si sahihi',
  'auth.acceptTerms':     'Tafadhali kubali Makubaliano ya Mtumiaji na Sera ya Faragha',
  'auth.enterCredentials': 'Tafadhali weka jina la mtumiaji na nywila',
  'auth.loginSuccess':    'Umeingia mfumo',
  'auth.logoutSuccess':   'Umetoka mfumo',
  'auth.credentials':     'Weka taarifa zako kuingia mfumo',

  // Offline
  'offline.offline':      'Nje ya Mtandao',
  'offline.online':       'Mtandaoni',
  'offline.syncing':      'Inasawazisha…',
  'offline.pendingSync':  'zinasubiri kusawazishwa',
  'offline.syncNow':      'Sawazisha Sasa',
  'offline.offlineMode':  'Hali ya Nje ya Mtandao',
  'offline.dataWillSync': 'Data itasawazishwa unapounganika',

  // Protection
  'protection.protected':   'Imehifadhiwa',
  'protection.unprotected': 'Haihifadhiwa',
  'protection.modeOn':      'Hali ya Ulinzi: Imewashwa',
  'protection.modeOff':     'Hali ya Ulinzi: Imezimwa',

  // Access denied
  'access.denied':        'Upatikanaji Umekataliwa',
  'access.noPermission':  'Huna ruhusa ya kufikia ukurasa huu.',
  'access.contactAdmin':  'Wasiliana na msimamizi wako kupata ruhusa.',
  'access.goBack':        'Rudi Nyuma',
  'access.goHome':        'Rudi Nyumbani',

  // System Integrity
  'integrity.title':      'Uadilifu wa Mfumo',
  'integrity.subtitle':   'Angalia afya ya mfumo, simamia pointi za kurejesha, na hakiki ulinzi wa moduli',
  'integrity.runCheck':   'Endesha Ukaguzi',
  'integrity.checking':   'Inakagua…',
  'integrity.passed':     'imepita',
  'integrity.failed':     'imeshindwa',
  'integrity.restorePoints': 'Pointi za Kurejesha',
  'integrity.createPoint': 'Tengeneza Pointi ya Kurejesha',
  'integrity.noPoints':   'Hakuna pointi za kurejesha zilizohifadhiwa',
  'integrity.restoreFrom': 'Rejesha kutoka pointi hii?',
  'integrity.deletePoint': 'Futa pointi ya kurejesha?',
  'integrity.moduleLock': 'Jedwali la Ulinzi wa Moduli',
  'integrity.healthy':    'Iko Sawa',
  'integrity.systemHealth': 'Afya ya Mfumo',
  'integrity.lastChecked': 'Ilikaguliwa mara ya mwisho',

  // Backup
  'backup.title':         'Kituo cha Hifadhi',
  'backup.localBackup':   'Hifadhi ya Ndani',
  'backup.cloudBackup':   'Hifadhi ya Wingu',
  'backup.backupNow':     'Hifadhi Sasa',
  'backup.restore':       'Rejesha',
  'backup.history':       'Historia ya Hifadhi',
  'backup.encrypted':     'Imesimbwa',
  'backup.format':        'Muundo',
  'backup.size':          'Ukubwa',
  'backup.noHistory':     'Hakuna hifadhi bado',

  // Confirmations
  'confirm.deleteTitle':  'Futa',
  'confirm.deleteDesc':   'Kitendo hiki hakiwezi kutenduliwa.',
  'confirm.areYouSure':   'Una uhakika?',
  'confirm.undone':       'Hii haiwezi kutenduliwa.',
  'confirm.proceed':      'Endelea',

  // Auth
  'auth.welcomeBack':     'Karibu tena',

  // Actions (extended)
  'action.new':           'Mpya',
  'action.update':        'Sasisha',
  'action.saveChanges':   'Hifadhi Mabadiliko',
  'action.searching':     'Inatafuta…',
  'action.creating':      'Inaunda…',
  'action.checking':      'Inakagua…',
  'action.deleteAll':     'Futa Zote',
  'action.deletePermanently': 'Futa Kabisa',
  'action.goBack':        'Rudi Nyuma',
  'action.goHome':        'Rudi Nyumbani',
  'action.restoreNow':    'Rejesha Sasa',
  'action.viewAll':       'Angalia Zote',
  'action.viewReport':    'Angalia Ripoti',

  // Labels (generic)
  'label.allStatus':      'Hali Zote',
  'label.amountTZS':      'Kiasi (TZS)',
  'label.fillRequired':   'Tafadhali jaza sehemu zote zinazohitajika',
  'label.latency':        'Muda wa Kujibu',
  'label.module':         'Moduli',
  'label.patient':        'Mgonjwa',
  'label.route':          'Njia',
  'label.table':          'Jedwali',
  'label.tryDifferentSearch': 'Jaribu maneno tofauti ya utafutaji',
  'label.unknownError':   'Hitilafu isiyojulikana',

  // Status badges

  // Patient (extended)
  'patient.totalPatients':    'wagonjwa wote',
  'patient.registerNew':      'Sajili Mgonjwa',
  'patient.createRecord':     'Tengeneza rekodi mpya ya mgonjwa',
  'patient.fillInfo':         'Jaza taarifa za mgonjwa',
  'patient.information':      'Taarifa za Mgonjwa',
  'patient.records':          'Rekodi za Wagonjwa',
  'patient.searchPlaceholder': 'Tafuta kwa jina, simu au nambari ya mgonjwa…',
  'patient.notFound':         'Hakuna wagonjwa waliopatikana',
  'patient.notFoundDetail':   'Mgonjwa hajapatikana',
  'patient.id':               'Nambari ya Mgonjwa',
  'patient.fullNamePlaceholder': 'Ingiza jina kamili la mgonjwa',
  'patient.fullNameRequired': 'Jina kamili linahitajika',
  'patient.phonePlaceholder': 'Nambari ya simu',
  'patient.selectGender':     'Chagua jinsia',
  'patient.addressPlaceholder': 'Mtaa, kata, wilaya…',
  'patient.registered':       'Mgonjwa amesajiliwa',
  'patient.saved':            'Mgonjwa amehifadhiwa',
  'patient.savedOffline':     'Mgonjwa amehifadhiwa bila mtandao. Italandanishwa mtandaoni.',
  'patient.updated':          'Mgonjwa amesasishwa',
  'patient.deleted':          'Mgonjwa amefutwa',
  'patient.saveFailed':       'Imeshindwa kuhifadhi mgonjwa',
  'patient.loadFailed':       'Imeshindwa kupakia taarifa za mgonjwa',
  'patient.deleteFailed':     'Imeshindwa kufuta mgonjwa',
  'patient.edit':             'Hariri Mgonjwa',
  'patient.testOrders':       'Maombi ya Vipimo',
  'patient.noTests':          'Hakuna vipimo vilivyoombwa bado',
  'patient.deleteButton':     'Futa Mgonjwa',

  // Orders (extended)
  'order.subtitle':       'Chagua mgonjwa na vipimo vya kuomba',
  'order.searchTests':    'Tafuta vipimo…',
  'order.selectPatient':  'Tafadhali chagua mgonjwa',
  'order.selectTest':     'Tafadhali chagua angalau kipimo kimoja',
  'order.failed':         'Imeshindwa kuweka ombi',
  'order.new':            'Ombi Jipya',
  'order.deleted':        'Ombi la kipimo limefutwa kabisa',
  'order.deleteOrder':    'Futa ombi la kipimo',
  'order.deleteTitle':    'Futa Ombi la Kipimo?',

  // Results (extended)
  'result.subtitle':          'Ingiza na simamia matokeo ya vipimo kwa wagonjwa wote',
  'result.searchPlaceholder': 'Tafuta kwa jina la mgonjwa, nambari au jina la kipimo…',
  'result.enterValue':        'Tafadhali ingiza thamani ya matokeo',
  'result.saved':             'Matokeo yamehifadhiwa — arifa imetumwa Mapokezi',
  'result.cleared':           'Matokeo yamefutwa — kipimo kimerudishwa kwenye Inasubiri',
  'result.noMatch':           'Hakuna matokeo yanayolingana na utafutaji wako',
  'result.noOrders':          'Hakuna maombi ya vipimo yaliyopatikana',
  'result.edit':              'Hariri matokeo',
  'result.enter':             'Ingiza matokeo',
  'result.clear':             'Futa matokeo',
  'result.save':              'Hifadhi Matokeo',
  'result.resultDate':        'Tarehe ya matokeo',
  'result.orderDate':         'Tarehe ya ombi',
  'result.newSubtitle':       'Arifa za kiotomatiki kwa matokeo ya vipimo yaliyokamilika',
  'result.noNew':             'Hakuna matokeo mapya',
  'result.noViewed':          'Hakuna matokeo yaliyoangaliwa bado',
  'result.newHint':           'Matokeo mapya yataonekana hapa wakati mataalam wanapoahifadhi',
  'result.viewed':            'Matokeo Yaliyoangaliwa',
  'result.viewedHistory':     'Historia ya Matokeo Yaliyoangaliwa',
  'result.deleteAllTitle':    'Futa Matokeo Yote?',
  'result.notificationDeleted':   'Arifa imefutwa',
  'result.notificationsDeleted':  'Arifa zimefutwa',
  'result.nothingToDelete':   'Hakuna cha kufuta',
  'result.enterResults':      'Ingiza Matokeo',

  // Billing (extended)
  'billing.loadFailed':       'Imeshindwa kupakia bili',
  'billing.updated':          'Bili imesasishwa',
  'billing.updateFailed':     'Imeshindwa kusasisha bili',
  'billing.deleted':          'Bili imefutwa',
  'billing.deleteFailed':     'Imeshindwa kufuta bili',
  'billing.searchPlaceholder': 'Tafuta nambari ya bili au mgonjwa…',
  'billing.billsAndReceipts': 'Bili na Risiti',
  'billing.billNo':           'Nambari ya Bili',
  'billing.deleteTitle':      'Futa Bili?',
  'billing.deleteButton':     'Futa Bili',

  // Expenses (extended)
  'expense.loadFailed':       'Imeshindwa kupakia matumizi',
  'expense.updated':          'Matumizi yamesasishwa',
  'expense.recorded':         'Matumizi yamerekodi',
  'expense.saveFailed':       'Imeshindwa kuhifadhi matumizi',
  'expense.deleted':          'Matumizi yamefutwa',
  'expense.deleteFailed':     'Imeshindwa kufuta matumizi',
  'expense.add':              'Ongeza Matumizi',
  'expense.edit':             'Hariri Matumizi',
  'expense.records':          'Rekodi za Matumizi',
  'expense.searchPlaceholder': 'Tafuta kategoria au maelezo…',
  'expense.allCategories':    'Kategoria Zote',
  'expense.descriptionPlaceholder': 'Maelezo mafupi ya matumizi',
  'expense.notes':            'Maelezo zaidi (si lazima)',
  'expense.notesPlaceholder': 'Maelezo ya ziada…',
  'expense.selectCategory':   'Chagua kategoria…',
  'expense.deleteTitle':      'Futa Matumizi?',
  'expense.deleteConfirm':    'Hii itafuta kabisa rekodi hii ya matumizi. Kitendo hiki hakiwezi kutenduliwa.',
  'expense.deleteButton':     'Futa Matumizi',

  // Other Payments (extended)
  'payment.loadFailed':       'Imeshindwa kupakia malipo',
  'payment.updated':          'Malipo yamesasishwa',
  'payment.recorded':         'Malipo yamerekodi',
  'payment.saveFailed':       'Imeshindwa kuhifadhi malipo',
  'payment.deleted':          'Malipo yamefutwa',
  'payment.deleteFailed':     'Imeshindwa kufuta malipo',
  'payment.add':              'Ongeza Malipo',
  'payment.edit':             'Hariri Malipo',
  'payment.records':          'Rekodi za Malipo',
  'payment.searchPlaceholder': 'Tafuta jina la mlipaji au huduma…',
  'payment.addFirst':         'Ongeza Malipo ya Kwanza',
  'payment.deleteTitle':      'Futa Malipo?',
  'payment.deleteConfirm':    'Hii itafuta kabisa rekodi hii ya malipo. Kitendo hiki hakiwezi kutenduliwa.',
  'payment.deleteButton':     'Futa Malipo',

  // Test Types (extended)
  'testType.loadFailed':      'Imeshindwa kupakia orodha ya vipimo',
  'testType.nameRequired':    'Jina la kipimo linahitajika',
  'testType.priceRequired':   'Bei sahihi inahitajika',
  'testType.updated':         'Kipimo kimesasishwa',
  'testType.added':           'Kipimo kimeongezwa',
  'testType.saveFailed':      'Imeshindwa kuhifadhi kipimo',
  'testType.cannotDelete':    'Haiwezekani kufuta: kipimo kina maombi yaliyopo',
  'testType.deleted':         'Kipimo kimefutwa',
  'testType.deleteFailed':    'Imeshindwa kufuta kipimo',
  'testType.add':             'Ongeza Kipimo',
  'testType.addNew':          'Ongeza Kipimo Kipya',
  'testType.edit':            'Hariri Kipimo',
  'testType.searchPlaceholder': 'Tafuta vipimo au kategoria…',
  'testType.name':            'Jina la Kipimo',
  'testType.price':           'Bei (TZS)',
  'testType.unit':            'Kitengo',
  'testType.refRange':        'Kiwango cha Marejeleo',
  'testType.description':     'Maelezo',
  'testType.testsConfigured': 'vipimo vilivyowekwa',
  'testType.deleteTitle':     'Futa Kipimo?',

  // Users (extended)
  'user.usernameRequired':    'Jina la mtumiaji linahitajika',
  'user.usernameInvalid':     'Jina la mtumiaji: herufi, nambari, . na _ pekee',
  'user.passwordShort':       'Nywila lazima iwe na herufi 8 au zaidi',
  'user.updated':             'Mtumiaji amesasishwa',
  'user.created':             'Mtumiaji ameundwa',
  'user.cannotDeleteSelf':    'Huwezi kufuta akaunti yako mwenyewe',
  'user.deleted':             'Mtumiaji amefutwa',
  'user.deleteFailed':        'Imeshindwa kufuta mtumiaji',
  'user.systemUsers':         'watumiaji wa mfumo',
  'user.addNewUser':          'Ongeza Mtumiaji Mpya',
  'user.updateUser':          'Sasisha Mtumiaji',
  'user.createUser':          'Unda Mtumiaji',
  'user.passwordPlaceholder': 'Angalau herufi 8',
  'user.deleteTitle':         'Futa Mtumiaji?',

  // Roles
  'role.admin':               'Msimamizi',
  'role.adminDesc':           'Ufikiaji kamili wa moduli zote',
  'role.technician':          'Mtaalamu wa Maabara',
  'role.technicianDesc':      'Wagonjwa, vipimo, matokeo na ripoti',
  'role.receptionist':        'Karani wa Mapokezi',
  'role.receptionistDesc':    'Usajili, bili na malipo pekee',
  'role.viewer':              'Mtazamaji',
  'role.viewerDesc':          'Ripoti za wagonjwa tu (kusoma)',

  // Access Denied (extended)
  'access.yourRole':          'Jukumu lako ni',

  // Dashboard (extended)
  'dashboard.registeredToday':    'Walisajiliwa Leo',
  'dashboard.testsCompleted':     'Vipimo Vilivyokamilika',
  'dashboard.pendingResults':     'Matokeo Yanayosubiri',
  'dashboard.awaitingEntry':      'Inasubiri Kuingizwa',
  'dashboard.billingPayments':    'Bili na Malipo',
  'dashboard.allExpenses':        'Matumizi Yote',
  'dashboard.financialOverview':  'Muhtasari wa Fedha',
  'dashboard.revenueMinusExpenses': 'Mapato minus matumizi',
  'dashboard.quickAccess':        'Ufikiaji wa Haraka',

  // System Integrity (extended)
  'integrity.check':              'Ukaguzi wa Uadilifu',
  'integrity.checkPassed':        'Ukaguzi wa uadilifu umepita',
  'integrity.modulesHealthy':     'moduli ziko sawa',
  'integrity.checkFailed':        'Ukaguzi wa uadilifu umepata matatizo',
  'integrity.moduleErrors':       'moduli zenye makosa',
  'integrity.checkError':         'Ukaguzi umeshindwa',
  'integrity.pointCreated':       'Pointi ya kurejesha imeundwa kwa mafanikio',
  'integrity.pointCreateFailed':  'Imeshindwa kuunda pointi ya kurejesha',
  'integrity.restored':           'Imerejeshwa',
  'integrity.recordsFrom':        'rekodi kutoka',
  'integrity.issuesDuringRestore': 'tatizo(s) wakati wa kurejesha',
  'integrity.restoreFailed':      'Kurejesha kumeshindwa',
  'integrity.pointDeleted':       'Pointi ya kurejesha imefutwa',
  'integrity.pointDownloaded':    'Pointi ya kurejesha imepakuliwa kama faili .ilz',
  'integrity.downloadFailed':     'Kupakua kumeshindwa',
  'integrity.pointsDesc':         'Picha zilizosimbwa za data yote ya mfumo. Zinaundwa otomatiki kabla ya shughuli kuu. Upeo wa 5 — ya zamani zaidi inafutwa otomatiki.',
  'integrity.restoring':          'Inarejeshwa…',
  'integrity.noPointsSaved':      'Hakuna pointi za kurejesha zilizohifadhiwa',
  'integrity.pointsHint':         'Unda moja wewe mwenyewe, au zinaundwa otomatiki kabla ya shughuli kuu.',
  'integrity.downloadIlz':        'Pakua kama .ilz',
  'integrity.restoreTitle':       'Rejesha kutoka pointi hii',
  'integrity.moduleMatrix':       'Jedwali la Ulinzi wa Moduli',
  'integrity.moduleMatrixDesc':   'Moduli zote za mfumo na ngazi yao ya ufikiaji. Moduli zilizolindwa zinatekeleza kizuizi kulingana na jukumu otomatiki.',
  'integrity.accessTier':         'Ngazi ya Ufikiaji',
  'integrity.adminOnly':          'Msimamizi Peke Yake',
  'integrity.adminTech':          'Msimamizi + Mtaalamu',
  'integrity.allRoles':           'Majukumu Yote',
  'integrity.locked':             'Imefungwa',
  'integrity.open':               'Wazi',
  'integrity.lockedDesc':         'Imefungwa — imezuiwa kwa jukumu',
  'integrity.openDesc':           'Wazi — inaweza kufikiwa na majukumu mengi',
  'integrity.adminConfigNote':    'Mipangilio ya mfumo ndani ya kurasa wazi bado ni ya Msimamizi pekee',
  'integrity.howItWorks':         'Jinsi Ulinzi wa Uadilifu wa Mfumo Unavyofanya Kazi',
  'integrity.restoreConfirmTitle': 'Rejesha kutoka pointi hii?',
  'integrity.deletePointTitle':   'Futa pointi ya kurejesha?',
  'integrity.deletePointConfirm': 'Hii itafuta kabisa pointi ya kurejesha. Hii haiwezi kutenduliwa.',
};

export const translations: Record<Language, TranslationDict> = { en, sw };

/** Available languages list */
export const LANGUAGES: { code: Language; label: string; nativeLabel: string }[] = [
  { code: 'en', label: 'English',    nativeLabel: 'English'    },
  { code: 'sw', label: 'Kiswahili',  nativeLabel: 'Kiswahili'  },
];
