        const ENV_SUPABASE_URL = "__SUPABASE_URL__";
        const ENV_SUPABASE_ANON_KEY = "__SUPABASE_ANON_KEY__";

        const SUPABASE_URL = (typeof ENV_SUPABASE_URL !== 'undefined' && !ENV_SUPABASE_URL.startsWith('__')) ? ENV_SUPABASE_URL : '';
        const SUPABASE_ANON_KEY = (typeof ENV_SUPABASE_ANON_KEY !== 'undefined' && !ENV_SUPABASE_ANON_KEY.startsWith('__')) ? ENV_SUPABASE_ANON_KEY : '';

        // IndexedDB helper for FileHandle persistence across refreshes
        const IDB_NAME = 'NutriTrackFileHandleDB';
        const IDB_STORE = 'handles';

        function openFileHandleDB() {
            return new Promise((resolve, reject) => {
                const req = indexedDB.open(IDB_NAME, 1);
                req.onerror = () => reject(req.error);
                req.onsuccess = () => resolve(req.result);
                req.onupgradeneeded = e => {
                    const db = e.target.result;
                    if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
                };
            });
        }

        async function saveHandleToIDB(handle) {
            try {
                const db = await openFileHandleDB();
                const tx = db.transaction(IDB_STORE, 'readwrite');
                tx.objectStore(IDB_STORE).put(handle, 'dbFileHandle');
            } catch (e) {
                console.warn('Could not save file handle to IndexedDB', e);
            }
        }

        async function getHandleFromIDB() {
            try {
                const db = await openFileHandleDB();
                return new Promise((resolve) => {
                    const tx = db.transaction(IDB_STORE, 'readonly');
                    const req = tx.objectStore(IDB_STORE).get('dbFileHandle');
                    req.onsuccess = () => resolve(req.result || null);
                    req.onerror = () => resolve(null);
                });
            } catch (e) {
                return null;
            }
        }

        const INITIAL_DEFAULT_FOOD_DB = [
            { id: 'db_1', name: 'Apple', calories: 52, protein: 0.3, carbs: 14, fat: 0.2, sodium: 1, potassium: 107, calcium: 6, iron: 0.1, vitaminC: 4.6, baseQty: 100, baseUnit: 'g' },
            { id: 'db_2', name: 'Banana', calories: 89, protein: 1.1, carbs: 23, fat: 0.3, sodium: 1, potassium: 358, calcium: 5, iron: 0.3, vitaminC: 8.7, baseQty: 100, baseUnit: 'g' },
            { id: 'db_3', name: 'Chicken Breast (Cooked)', calories: 165, protein: 31, carbs: 0, fat: 3.6, sodium: 74, potassium: 256, calcium: 15, iron: 1.0, vitaminC: 0, baseQty: 100, baseUnit: 'g' },
            { id: 'db_4', name: 'White Rice (Cooked)', calories: 130, protein: 2.7, carbs: 28, fat: 0.3, sodium: 1, potassium: 35, calcium: 10, iron: 0.2, vitaminC: 0, baseQty: 100, baseUnit: 'g' },
            { id: 'db_5', name: 'Brown Rice (Cooked)', calories: 111, protein: 2.6, carbs: 23, fat: 0.9, sodium: 2, potassium: 43, calcium: 3, iron: 0.4, vitaminC: 0, baseQty: 100, baseUnit: 'g' },
            { id: 'db_6', name: 'Whole Milk', calories: 61, protein: 3.2, carbs: 4.8, fat: 3.3, sodium: 43, potassium: 150, calcium: 113, iron: 0.03, vitaminC: 1, baseQty: 100, baseUnit: 'ml' },
            { id: 'db_7', name: 'Whole Large Egg', calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5, sodium: 142, potassium: 135, calcium: 50, iron: 1.2, vitaminC: 0, baseQty: 100, baseUnit: 'g' },
            { id: 'db_8', name: 'Oats / Oatmeal (Raw)', calories: 389, protein: 16.9, carbs: 66.3, fat: 6.9, sodium: 2, potassium: 429, calcium: 54, iron: 4.7, vitaminC: 0, baseQty: 100, baseUnit: 'g' },
            { id: 'db_9', name: 'Salmon Filet (Cooked)', calories: 206, protein: 22, carbs: 0, fat: 12, sodium: 60, potassium: 363, calcium: 9, iron: 0.5, vitaminC: 0, baseQty: 100, baseUnit: 'g' },
            { id: 'db_10', name: 'Almonds', calories: 579, protein: 21, carbs: 22, fat: 50, sodium: 1, potassium: 733, calcium: 268, iron: 3.7, vitaminC: 0, baseQty: 100, baseUnit: 'g' },
            { id: 'db_11', name: 'Paneer (Cottage Cheese)', calories: 265, protein: 18, carbs: 1.2, fat: 20, sodium: 20, potassium: 100, calcium: 200, iron: 0.1, vitaminC: 0, baseQty: 100, baseUnit: 'g' },
            { id: 'db_12', name: 'Roti / Chapati', calories: 297, protein: 11, carbs: 52, fat: 3.8, sodium: 300, potassium: 150, calcium: 20, iron: 2.5, vitaminC: 0, baseQty: 100, baseUnit: 'g' },
            { id: 'db_13', name: 'Yellow Dal (Lentil Soup)', calories: 116, protein: 9, carbs: 20, fat: 0.4, sodium: 200, potassium: 300, calcium: 19, iron: 2.1, vitaminC: 1.5, baseQty: 100, baseUnit: 'g' },
            { id: 'db_14', name: 'Greek Yogurt (Plain)', calories: 59, protein: 10, carbs: 3.6, fat: 0.4, sodium: 36, potassium: 141, calcium: 110, iron: 0.1, vitaminC: 0, baseQty: 100, baseUnit: 'g' },
            { id: 'db_15', name: 'Groundnuts / Peanuts (Roasted)', calories: 585, protein: 25.8, carbs: 16.1, fat: 49.2, sodium: 5, potassium: 705, calcium: 92, iron: 4.5, vitaminC: 0, baseQty: 100, baseUnit: 'g' },
            { id: 'db_16', name: 'Idli', calories: 133, protein: 3.8, carbs: 28, fat: 0.5, sodium: 180, potassium: 85, calcium: 15, iron: 0.8, vitaminC: 0, baseQty: 100, baseUnit: 'g' },
            { id: 'db_17', name: 'Dosa (Plain)', calories: 167, protein: 3.9, carbs: 29, fat: 4.1, sodium: 250, potassium: 95, calcium: 18, iron: 0.9, vitaminC: 0, baseQty: 100, baseUnit: 'g' },
            { id: 'db_18', name: 'Biryani (Chicken)', calories: 200, protein: 9, carbs: 22, fat: 8, sodium: 350, potassium: 180, calcium: 25, iron: 1.5, vitaminC: 2, baseQty: 100, baseUnit: 'g' }
        ];

        function calorieApp() {
            return {
                darkMode: false,
                selectedDate: '',
                dailyTarget: 1200,
                macroTargets: { protein: 90, carbs: 135, fat: 33 },
                waterTargetMl: 2000,
                waterIntakeMl: 0,
                waterAmountInput: 250,

                foodEntries: [],
                builtinFoodDatabase: [],
                fileHandle: null,

                totalCalories: 0,
                totalProtein: 0,
                totalCarbs: 0,
                totalFat: 0,
                totalSodium: 0,
                totalPotassium: 0,
                totalCalcium: 0,
                totalIron: 0,
                totalVitaminC: 0,

                toast: { show: false, message: '', icon: '✅' },
                showHelpModal: false,
                showAddModal: false,
                showSettingsModal: false,
                showAuthModal: false,
                editingEntryId: null,
                addMode: 'search',

                // Supabase & Auth State
                supabaseClient: null,
                dbConnected: false,
                isUserApproved: false,
                userEmail: '',
                isSignUp: false,
                authEmail: '',
                authPassword: '',

                searchQuery: '',
                searchResults: [],
                isSearching: false,
                selectedFood: null,
                servingQuantity: 100,
                servingUnit: 'g',

                showDbEditForm: false,
                editingDbItem: { id: '', name: '', calories: '', baseQty: 100, baseUnit: 'g', protein: '', carbs: '', fat: '', sodium: '', potassium: '', calcium: '', iron: '', vitaminC: '' },
                customFood: { name: '', calories: '', servingUnit: '1 serving', carbs: '', protein: '', fat: '', sodium: '', potassium: '' },

                getContributingFoods(nutrientKey) {
                    return this.foodEntries
                        .filter(item => (Number(item[nutrientKey]) || 0) > 0)
                        .map(item => ({
                            name: item.name,
                            amount: Number(item[nutrientKey]) || 0,
                            unit: (nutrientKey === 'protein' || nutrientKey === 'carbs' || nutrientKey === 'fat') ? 'g' : 'mg'
                        }));
                },

                showTooltip(event) {
                    const trigger = event.currentTarget;
                    const tooltip = trigger.querySelector('[data-tooltip]');
                    if (!tooltip) return;

                    tooltip.style.display = 'block';
                    requestAnimationFrame(() => {
                        const triggerRect = trigger.getBoundingClientRect();
                        const tooltipRect = tooltip.getBoundingClientRect();
                        const viewportMargin = 8;
                        const maxLeft = Math.max(viewportMargin, window.innerWidth - tooltipRect.width - viewportMargin);
                        let left = triggerRect.left + (triggerRect.width - tooltipRect.width) / 2;
                        left = Math.max(viewportMargin, Math.min(left, maxLeft));

                        let top = triggerRect.top - tooltipRect.height - 8;
                        if (top < viewportMargin) {
                            top = triggerRect.bottom + 8;
                        }
                        top = Math.max(viewportMargin, Math.min(top, window.innerHeight - tooltipRect.height - viewportMargin));

                        tooltip.style.left = `${left}px`;
                        tooltip.style.top = `${top}px`;
                    });
                },

                hideTooltip(event) {
                    const tooltip = event.currentTarget.querySelector('[data-tooltip]');
                    if (tooltip) tooltip.style.display = '';
                },

                getTodayString() {
                    const today = new Date();
                    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
                },

                getDateSubtitle() {
                    if (!this.selectedDate) return '';
                    if (this.selectedDate === this.getTodayString()) return 'Today';
                    const parts = this.selectedDate.split('-');
                    return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
                },

                changeDate(offset) {
                    const parts = this.selectedDate.split('-');
                    const d = new Date(parts[0], parts[1] - 1, parts[2]);
                    d.setDate(d.getDate() + offset);
                    this.selectedDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                    this.loadDayData();
                },

                toggleDarkMode() {
                    this.darkMode = !this.darkMode;
                    document.documentElement.classList.toggle('dark', this.darkMode);
                },

                async initApp() {
                    var self = this;
                    this.selectedDate = this.getTodayString();

                    const cachedHandle = await getHandleFromIDB();
                    if (cachedHandle) {
                        try {
                            if ((await cachedHandle.queryPermission({ mode: 'readwrite' })) === 'granted') {
                                self.fileHandle = cachedHandle;
                                const file = await cachedHandle.getFile();
                                self.builtinFoodDatabase = JSON.parse(await file.text());
                            }
                        } catch (e) {
                            console.warn('Cached handle permission expired or invalid', e);
                        }
                    }

                    if (!self.fileHandle || self.builtinFoodDatabase.length === 0) {
                        await this.loadLocalFoodDbJson();
                    }

                    const savedTarget = localStorage.getItem('dailyTarget');
                    if (savedTarget && !isNaN(parseInt(savedTarget))) {
                        this.dailyTarget = parseInt(savedTarget);
                    } else {
                        this.dailyTarget = 1200;
                    }
                    const savedWaterTarget = Number(localStorage.getItem('waterTargetMl'));
                    if (Number.isFinite(savedWaterTarget) && savedWaterTarget > 0) {
                        this.waterTargetMl = Math.min(10000, Math.max(250, savedWaterTarget));
                    }
                    this.onSliderChange();

                    if (SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase) {
                        self.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
                        
                        const { data: { session } } = await self.supabaseClient.auth.getSession();
                        if (session && session.user) {
                            self.dbConnected = true;
                            self.userEmail = session.user.email;
                            const { data: profileData } = await self.supabaseClient
                                .from('user_profiles')
                                .select('is_approved')
                                .eq('id', session.user.id)
                                .single();
                            self.isUserApproved = profileData ? profileData.is_approved : false;
                        }

                        self.supabaseClient.auth.onAuthStateChange(async function(event, session) {
                            if (session && session.user) {
                                self.dbConnected = true;
                                self.userEmail = session.user.email;
                                const { data: profileData } = await self.supabaseClient
                                    .from('user_profiles')
                                    .select('is_approved')
                                    .eq('id', session.user.id)
                                    .single();
                                self.isUserApproved = profileData ? profileData.is_approved : false;
                                await self.loadDayData();
                            } else {
                                self.dbConnected = false;
                                self.isUserApproved = false;
                                self.userEmail = '';
                            }
                        });
                    }

                    await this.loadDayData();
                    this.refreshSearchResults();
                },

                onSliderChange() {
                    if (this.dailyTarget < 1200) this.dailyTarget = 1200;
                    if (this.dailyTarget > 2000) this.dailyTarget = 2000;

                    localStorage.setItem('dailyTarget', this.dailyTarget.toString());

                    this.macroTargets = {
                        protein: Math.round((this.dailyTarget * 0.30) / 4),
                        carbs: Math.round((this.dailyTarget * 0.45) / 4),
                        fat: Math.round((this.dailyTarget * 0.25) / 9)
                    };
                },

                openAuthModal() {
                    this.showAuthModal = true;
                },

                async handleEmailAuth() {
    var self = this;
    if (!this.authEmail || !this.authPassword) {
        this.showToast('Please provide email and password', '⚠️');
        return;
    }

    if (!this.supabaseClient) {
        this.showToast('Supabase is not configured. Check SUPABASE_URL and SUPABASE_ANON_KEY.', '❌');
        return;
    }

    try {
        if (this.isSignUp) {
            const { error } = await self.supabaseClient.auth.signUp({
                email: self.authEmail,
                password: self.authPassword
            });
            if (error) throw error;
            self.showToast('Registration complete! Check your email to verify.', '✅');
        } else {
            const { data, error } = await self.supabaseClient.auth.signInWithPassword({
                email: self.authEmail,
                password: self.authPassword
            });
            if (error) throw error;
            self.dbConnected = true;
            self.userEmail = data.user.email;
            const { data: profileData } = await self.supabaseClient
                .from('user_profiles')
                .select('is_approved')
                .eq('id', data.user.id)
                .single();
            self.isUserApproved = profileData ? profileData.is_approved : false;
            self.showAuthModal = false;
            self.showToast('Successfully signed in!', '⚡');
            await self.loadDayData();
        }
    } catch (err) {
        console.error(err);
        self.showToast(err.message || 'Authentication error', '❌');
    }
},

async logoutUser() {
    if (this.supabaseClient) {
        await this.supabaseClient.auth.signOut();
    }
    this.dbConnected = false;
    this.isUserApproved = false;
    this.userEmail = '';
    await this.loadDayData();
    this.showToast('Signed out securely', '🔒');
},

                async loadLocalFoodDbJson() {
                    const savedDb = localStorage.getItem('localFoodDatabaseJson');
                    if (savedDb) {
                        try {
                            this.builtinFoodDatabase = JSON.parse(savedDb);
                        } catch (e) {
                            this.builtinFoodDatabase = [...INITIAL_DEFAULT_FOOD_DB];
                        }
                    } else {
                        this.builtinFoodDatabase = [...INITIAL_DEFAULT_FOOD_DB];
                        this.persistLocalFoodDbState();
                    }
                },

                async persistLocalFoodDbState() {
                    localStorage.setItem('localFoodDatabaseJson', JSON.stringify(this.builtinFoodDatabase, null, 2));
                    if (this.fileHandle) {
                        try {
                            if ((await this.fileHandle.requestPermission({ mode: 'readwrite' })) === 'granted') {
                                const writable = await this.fileHandle.createWritable();
                                await writable.write(JSON.stringify(this.builtinFoodDatabase, null, 2));
                                await writable.close();
                                this.showToast('Persisted to food-database.json on disk!', '💾');
                            }
                        } catch (e) {
                            console.error('Disk write error:', e);
                        }
                    }
                    this.refreshSearchResults();
                },

                async connectLocalDbFile() {
                    if (!('showOpenFilePicker' in window)) {
                        this.showToast('File System Access API not supported in this browser.', '⚠️');
                        return;
                    }
                    try {
                        let handle = this.fileHandle;
                        if (!handle) {
                            const [pickedHandle] = await window.showOpenFilePicker({
                                types: [{ description: 'JSON Database File', accept: { 'application/json': ['.json'] } }],
                                multiple: false
                            });
                            handle = pickedHandle;
                            this.fileHandle = handle;
                            await saveHandleToIDB(handle);
                        } else {
                            if ((await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') {
                                const [pickedHandle] = await window.showOpenFilePicker({
                                    types: [{ description: 'JSON Database File', accept: { 'application/json': ['.json'] } }],
                                    multiple: false
                                });
                                handle = pickedHandle;
                                this.fileHandle = handle;
                                await saveHandleToIDB(handle);
                            }
                        }

                        const file = await handle.getFile();
                        const text = await file.text();
                        this.builtinFoodDatabase = JSON.parse(text);
                        this.persistLocalFoodDbState();
                        this.showToast(`Connected: ${file.name}`, '📂');
                    } catch (err) {
                        console.warn('File selection canceled or failed', err);
                    }
                },

                generateAndDownloadDefaultDb() {
                    this.builtinFoodDatabase = [...INITIAL_DEFAULT_FOOD_DB];
                    this.persistLocalFoodDbState();

                    const blob = new Blob([JSON.stringify(INITIAL_DEFAULT_FOOD_DB, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'food-database.json';
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    this.showToast('Created default food-database.json', '✨');
                },

                async saveEntryToLocalDbJson() {
                    if (!this.editingDbItem.name || !this.editingDbItem.calories) {
                        this.showToast('Please provide a name and calorie value', '⚠️');
                        return;
                    }

                    if (this.editingDbItem.id) {
                        const idx = this.builtinFoodDatabase.findIndex(i => i.id === this.editingDbItem.id);
                        if (idx !== -1) {
                            this.builtinFoodDatabase[idx] = { ...this.editingDbItem };
                        }
                    } else {
                        const newItem = {
                            id: 'db_' + Date.now(),
                            ...this.editingDbItem,
                            baseQty: Number(this.editingDbItem.baseQty) || 100,
                            baseUnit: this.editingDbItem.baseUnit || 'g'
                        };
                        this.builtinFoodDatabase.unshift(newItem);
                    }

                    await this.persistLocalFoodDbState();
                    this.showDbEditForm = false;
                    this.showToast('Updated food-database.json', '📚');
                },

                async deleteFromLocalDbJson(id) {
                    if (confirm('Delete this entry permanently from food-database.json?')) {
                        this.builtinFoodDatabase = this.builtinFoodDatabase.filter(i => i.id !== id);
                        await this.persistLocalFoodDbState();
                        this.showToast('Entry removed from JSON DB', '🗑️');
                    }
                },

                async addApiItemToLocalDb(item) {
                    const exists = this.builtinFoodDatabase.some(i => i.name.toLowerCase() === item.name.toLowerCase());
                    if (exists) {
                        this.showToast('Item already exists in food-database.json', 'ℹ️');
                        return;
                    }

                    const newDbEntry = {
                        id: 'db_' + Date.now(),
                        name: item.name,
                        calories: Number(item.calories) || 0,
                        protein: Number(item.protein) || 0,
                        carbs: Number(item.carbs) || 0,
                        fat: Number(item.fat) || 0,
                        sodium: Number(item.sodium) || 0,
                        potassium: Number(item.potassium) || 0,
                        calcium: Number(item.calcium) || 0,
                        iron: Number(item.iron) || 0,
                        vitaminC: Number(item.vitaminC) || 0,
                        baseQty: item.baseQty || 100,
                        baseUnit: item.baseUnit || 'g'
                    };

                    this.builtinFoodDatabase.unshift(newDbEntry);
                    await this.persistLocalFoodDbState();
                    this.showToast(`Saved "${item.name}" to food-database.json!`, '⭐');
                },

                refreshSearchResults() {
                    const localFormatted = this.builtinFoodDatabase.map(i => ({ ...i, source: 'Local JSON DB' }));
                    if (!this.searchQuery.trim()) {
                        this.searchResults = localFormatted;
                        return;
                    }
                    const q = this.searchQuery.toLowerCase();
                    this.searchResults = localFormatted.filter(i => i.name.toLowerCase().includes(q));
                },

                onSearchInput() {
                    this.refreshSearchResults();
                },

                // MULTI-API SEARCH WITH FAILBACKS & ROBUST ERROR HANDLING
async searchFoodAPIs() {
    if (!this.searchQuery.trim()) return;

    this.isSearching = true;

    const q = encodeURIComponent(this.searchQuery.trim());
    let apiResults = [];

    try {

        // 1. Try Open Food Facts API v2
        try {
            const res = await fetch(
                `https://world.openfoodfacts.org/api/v2/search?query=${q}&page_size=5`
            );

            if (res.ok) {
                const data = await res.json();

                if (data && data.products) {
                    const offItems = data.products.map(p => ({
                        id: 'off_' + (p._id || Math.random()),
                        name: p.product_name_en || p.product_name || 'Unnamed Product',
                        calories: Math.round(Number(p.nutriments?.['energy-kcal_100g'] || 0)),
                        protein: Math.round((Number(p.nutriments?.proteins_100g) || 0) * 10) / 10,
                        carbs: Math.round((Number(p.nutriments?.carbohydrates_100g) || 0) * 10) / 10,
                        fat: Math.round((Number(p.nutriments?.fat_100g) || 0) * 10) / 10,
                        sodium: Math.round((Number(p.nutriments?.sodium_100g) || 0) * 1000) || 0,
                        potassium: Math.round((Number(p.nutriments?.potassium_100g) || 0) * 1000) || 0,
                        calcium: Math.round((Number(p.nutriments?.calcium_100g) || 0) * 1000) || 0,
                        iron: Math.round((Number(p.nutriments?.iron_100g) || 0) * 1000) || 0,
                        vitaminC: Math.round((Number(p.nutriments?.['vitamin-c_100g'] || 0) * 1000) || 0),
                        baseQty: 100,
                        baseUnit: 'g',
                        source: 'Open Food Facts'
                    })).filter(p => p.name && p.calories > 0);

                    apiResults.push(...offItems);
                }
            }
        } catch (e) {
            console.warn('Open Food Facts API error, falling back...', e);
        }

        // 2. Try USDA FoodData Central API (Fallback / Secondary)
        if (apiResults.length === 0) {
            try {
                const usdaRes = await fetch(
                    `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=DEMO_KEY&query=${q}&pageSize=5`
                );

                if (usdaRes.ok) {
                    const usdaData = await usdaRes.json();

                    if (usdaData && usdaData.foods) {
                        const getNutrient = (nutrients, name) => {
                            const found = nutrients.find(n =>
                                n.nutrientName &&
                                n.nutrientName.toLowerCase().includes(name)
                            );
                            return found ? (found.value || 0) : 0;
                        };

                        const usdaItems = usdaData.foods.map(f => {
                            const nuts = f.foodNutrients || [];

                            return {
                                id: 'usda_' + f.fdcId,
                                name: f.description || 'USDA Food Item',
                                calories: Math.round(getNutrient(nuts, 'energy')),
                                protein: Math.round(getNutrient(nuts, 'protein') * 10) / 10,
                                carbs: Math.round(getNutrient(nuts, 'carbohydrate') * 10) / 10,
                                fat: Math.round(getNutrient(nuts, 'total lipid') * 10) / 10,
                                sodium: Math.round(getNutrient(nuts, 'sodium')),
                                potassium: Math.round(getNutrient(nuts, 'potassium')),
                                calcium: Math.round(getNutrient(nuts, 'calcium')),
                                iron: Math.round(getNutrient(nuts, 'iron') * 10) / 10,
                                vitaminC: Math.round(getNutrient(nuts, 'vitamin c') * 10) / 10,
                                baseQty: 100,
                                baseUnit: 'g',
                                source: 'USDA'
                            };
                        }).filter(f => f.calories > 0);

                        apiResults.push(...usdaItems);
                    }
                }
            } catch (err) {
                console.warn('USDA API error, relying on local database matrix', err);
            }
        }

        // 3. Local JSON DB Matches
        const localMatches = this.builtinFoodDatabase
            .filter(i =>
                i.name.toLowerCase().includes(this.searchQuery.trim().toLowerCase())
            )
            .map(i => ({
                ...i,
                source: 'Local JSON DB'
            }));

        // 4. Oracle Cloud Object Storage JSON DB
        let cloudMatches = [];

        try {
            const cloudDBUrl =
                'https://objectstorage.us-ashburn-1.oraclecloud.com/n/id4qgzdynuqp/b/Food-database-calorie-tracker-app-v2-2026/o/food-database.json';

            const cloudRes = await fetch(cloudDBUrl, {
                method: 'GET',
                cache: 'no-cache'
            });

            if (!cloudRes.ok) {
                throw new Error(
                    `Cloud DB HTTP error: ${cloudRes.status}`
                );
            }

            const cloudData = await cloudRes.json();

            if (!Array.isArray(cloudData)) {
                throw new Error('Cloud DB response is not a valid JSON array');
            }

            cloudMatches = cloudData
                .filter(i =>
                    i &&
                    typeof i.name === 'string' &&
                    i.name.toLowerCase().includes(
                        this.searchQuery.trim().toLowerCase()
                    )
                )
                .map((i, index) => ({
                    ...i,
                    id: i.id
                        ? 'cloud_' + i.id
                        : 'cloud_' + index,
                    source: 'Cloud DB'
                }));

            console.log(
                `Oracle Cloud DB: ${cloudMatches.length} matching foods found`
            );

        } catch (cloudErr) {
            console.warn(
                'Oracle Cloud DB error. Continuing without cloud results...',
                cloudErr
            );
        }

        // 5. Combine all results with local and cloud DB prioritized
        this.searchResults = [
            ...localMatches,
            ...cloudMatches,
            ...apiResults
        ];

        if (this.searchResults.length === 0) {
            this.showToast(
                'No foods found across APIs. Try adding a custom entry.',
                'ℹ️'
            );
        }

    } catch (err) {
        console.error('Food search error:', err);

        this.showToast(
            'An unexpected error occurred during food search.',
            '⚠️'
        );

    } finally {
        this.isSearching = false;
    }
},


                selectSearchFood(item) {
                    this.selectedFood = item;
                    this.servingQuantity = item.baseQty || 100;
                    this.servingUnit = item.baseUnit || 'g';
                },

                calculatePortionCalories() {
                    if (!this.selectedFood) return 0;
                    return Math.round(Number(this.selectedFood.calories) * (Number(this.servingQuantity) / (Number(this.selectedFood.baseQty) || 1)));
                },

                calculatePortionNutrient(field) {
                    if (!this.selectedFood) return 0;
                    return Math.round((Number(this.selectedFood[field]) || 0) * (Number(this.servingQuantity) / (Number(this.selectedFood.baseQty) || 1)) * 10) / 10;
                },

                async addSelectedFoodToLog() {
                    if (!this.selectedFood) return;
                    
                    const newEntryPayload = {
                        log_date: this.selectedDate,
                        entry_id: String(this.selectedFood.id || 'food_' + Date.now()),
                        item_name: this.selectedFood.name,
                        calories: this.calculatePortionCalories(),
                        serving_qty: Number(this.servingQuantity) || 1,
                        serving_unit: this.servingUnit || 'g',
                        protein: this.calculatePortionNutrient('protein'),
                        carbs: this.calculatePortionNutrient('carbs'),
                        fat: this.calculatePortionNutrient('fat'),
                        sodium: this.calculatePortionNutrient('sodium'),
                        potassium: this.calculatePortionNutrient('potassium'),
                        calcium: this.calculatePortionNutrient('calcium'),
                        iron: this.calculatePortionNutrient('iron'),
                        vitamin_c: this.calculatePortionNutrient('vitaminC'),
                        is_custom: false
                    };

                    if (this.dbConnected && this.supabaseClient && this.isUserApproved) {
                        try {
                            const { data, error } = await this.supabaseClient
                                .from('daily_logs')
                                .insert([newEntryPayload])
                                .select();
                            
                            if (error) throw error;
                            if (data && data.length > 0) {
                                newEntryPayload.id = data[0].id;
                            }
                        } catch (err) {
                            console.error('Supabase insert error:', err);
                            this.showToast('Cloud save failed: ' + err.message, '❌');
                            return;
                        }
                    } else {
                        newEntryPayload.id = 'log_' + Date.now();
                    }

                    const uiEntry = {
                        id: newEntryPayload.id,
                        name: newEntryPayload.item_name,
                        calories: newEntryPayload.calories,
                        servingQty: newEntryPayload.serving_qty,
                        servingUnit: newEntryPayload.serving_unit,
                        protein: newEntryPayload.protein,
                        carbs: newEntryPayload.carbs,
                        fat: newEntryPayload.fat,
                        sodium: newEntryPayload.sodium,
                        potassium: newEntryPayload.potassium,
                        calcium: newEntryPayload.calcium,
                        iron: newEntryPayload.iron,
                        vitaminC: newEntryPayload.vitamin_c,
                        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    };

                    this.foodEntries.push(uiEntry);
                    await this.saveDayData();
                    this.showAddModal = false;
                    this.showToast(`Logged ${uiEntry.name}`, '🍏');
                },

                async saveCustomOrEditedEntry() {
                    if (!this.customFood.name || !this.customFood.calories) return;
                    
                    const newEntryPayload = {
                        log_date: this.selectedDate,
                        entry_id: 'custom_' + Date.now(),
                        item_name: this.customFood.name,
                        calories: Number(this.customFood.calories),
                        serving_qty: 1,
                        serving_unit: this.customFood.servingUnit || 'serving',
                        protein: Number(this.customFood.protein) || 0,
                        carbs: Number(this.customFood.carbs) || 0,
                        fat: Number(this.customFood.fat) || 0,
                        sodium: Number(this.customFood.sodium) || 0,
                        potassium: Number(this.customFood.potassium) || 0,
                        calcium: Number(this.customFood.calcium) || 0,
                        iron: Number(this.customFood.iron) || 0,
                        vitamin_c: Number(this.customFood.vitaminC) || 0,
                        is_custom: true
                    };

                    if (this.dbConnected && this.supabaseClient && this.isUserApproved) {
                        try {
                            const { data, error } = await this.supabaseClient
                                .from('daily_logs')
                                .insert([newEntryPayload])
                                .select();
                            
                            if (error) throw error;
                            if (data && data.length > 0) {
                                newEntryPayload.id = data[0].id;
                            }
                        } catch (err) {
                            console.error('Supabase custom insert error:', err);
                            this.showToast('Cloud save failed: ' + err.message, '❌');
                            return;
                        }
                    } else {
                        newEntryPayload.id = 'custom_' + Date.now();
                    }

                    const uiEntry = {
                        id: newEntryPayload.id,
                        name: newEntryPayload.item_name,
                        calories: newEntryPayload.calories,
                        servingQty: newEntryPayload.serving_qty,
                        servingUnit: newEntryPayload.serving_unit,
                        protein: newEntryPayload.protein,
                        carbs: newEntryPayload.carbs,
                        fat: newEntryPayload.fat,
                        sodium: newEntryPayload.sodium,
                        potassium: newEntryPayload.potassium,
                        calcium: newEntryPayload.calcium,
                        iron: newEntryPayload.iron,
                        vitaminC: newEntryPayload.vitamin_c,
                        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    };

                    this.foodEntries.push(uiEntry);
                    await this.saveDayData();
                    this.showAddModal = false;
                    this.showToast(`Logged ${uiEntry.name}`, '✏️');
                },

                async loadDayData() {
                    var self = this;
                    try {
                        const waterLogs = JSON.parse(localStorage.getItem('waterLogs') || '{}');
                        self.waterIntakeMl = Math.max(0, Math.round(Number(waterLogs[self.selectedDate]) || 0));
                    } catch (e) {
                        self.waterIntakeMl = 0;
                    }
                    if (self.dbConnected && self.supabaseClient && self.isUserApproved) {
                        try {
                            const { data, error } = await self.supabaseClient
                                .from('daily_logs')
                                .select('*')
                                .eq('log_date', self.selectedDate);
                            if (!error && data) {
                                self.foodEntries = data.map(item => ({
                                    id: item.id,
                                    name: item.item_name,
                                    calories: Number(item.calories),
                                    servingQty: Number(item.serving_qty),
                                    servingUnit: item.serving_unit,
                                    protein: Number(item.protein) || 0,
                                    carbs: Number(item.carbs) || 0,
                                    fat: Number(item.fat) || 0,
                                    sodium: Number(item.sodium) || 0,
                                    potassium: Number(item.potassium) || 0,
                                    calcium: Number(item.calcium) || 0,
                                    iron: Number(item.iron) || 0,
                                    vitaminC: Number(item.vitamin_c) || 0,
                                    timestamp: item.created_at ? new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Logged'
                                }));
                                self.calculateTotals();
                                return;
                            }
                        } catch (e) {
                            console.warn('Cloud load failed, using local storage', e);
                        }
                    }
                    const logs = JSON.parse(localStorage.getItem('calorieLogs') || '{}');
                    this.foodEntries = logs[this.selectedDate] || [];
                    this.calculateTotals();
                },

                saveWaterTarget() {
                    const target = Number(this.waterTargetMl) || 2000;
                    this.waterTargetMl = Math.min(10000, Math.max(250, Math.round(target / 250) * 250));
                    localStorage.setItem('waterTargetMl', this.waterTargetMl.toString());
                },

                getWaterProgressPercentage() {
                    return this.waterTargetMl > 0 ? Math.round((this.waterIntakeMl / this.waterTargetMl) * 100) : 0;
                },

                addWater(amount = this.waterAmountInput) {
                    const milliliters = Math.round(Number(amount));
                    if (!Number.isFinite(milliliters) || milliliters < 1 || milliliters > 5000) {
                        this.showToast('Enter a water amount from 1 to 5,000 mL', '⚠️');
                        return;
                    }
                    this.waterIntakeMl += milliliters;
                    this.saveWaterLog();
                    this.showToast(`Added ${milliliters} mL water`, '💧');
                },

                removeWater(amount = 250) {
                    const milliliters = Math.max(0, Math.round(Number(amount) || 0));
                    this.waterIntakeMl = Math.max(0, this.waterIntakeMl - milliliters);
                    this.saveWaterLog();
                },

                saveWaterLog() {
                    let waterLogs = {};
                    try {
                        const savedLogs = JSON.parse(localStorage.getItem('waterLogs') || '{}');
                        if (savedLogs && typeof savedLogs === 'object' && !Array.isArray(savedLogs)) waterLogs = savedLogs;
                    } catch (e) {
                        console.warn('Could not read saved water logs; starting a new water log.', e);
                    }
                    waterLogs[this.selectedDate] = this.waterIntakeMl;
                    localStorage.setItem('waterLogs', JSON.stringify(waterLogs));
                },

                async saveDayData() {
                    const logs = JSON.parse(localStorage.getItem('calorieLogs') || '{}');
                    logs[this.selectedDate] = this.foodEntries;
                    localStorage.setItem('calorieLogs', JSON.stringify(logs));
                    this.calculateTotals();
                },

                async deleteEntry(id) {
                    var self = this;
                    if (self.dbConnected && self.supabaseClient && self.isUserApproved) {
                        try {
                            await self.supabaseClient.from('daily_logs').delete().eq('id', id);
                        } catch (e) {
                            console.warn('Cloud delete failed', e);
                        }
                    }
                    this.foodEntries = this.foodEntries.filter(i => i.id !== id);
                    await this.saveDayData();
                    this.showToast('Entry removed', '🗑️');
                },

                calculateTotals() {
                    this.totalCalories = this.foodEntries.reduce((s, i) => s + (Number(i.calories) || 0), 0);
                    this.totalCarbs = Math.round(this.foodEntries.reduce((s, i) => s + (Number(i.carbs) || 0), 0) * 10) / 10;
                    this.totalProtein = Math.round(this.foodEntries.reduce((s, i) => s + (Number(i.protein) || 0), 0) * 10) / 10;
                    this.totalFat = Math.round(this.foodEntries.reduce((s, i) => s + (Number(i.fat) || 0), 0) * 10) / 10;
                    this.totalSodium = Math.round(this.foodEntries.reduce((s, i) => s + (Number(i.sodium) || 0), 0));
                    this.totalPotassium = Math.round(this.foodEntries.reduce((s, i) => s + (Number(i.potassium) || 0), 0));
                    this.totalCalcium = Math.round(this.foodEntries.reduce((s, i) => s + (Number(i.calcium) || 0), 0));
                    this.totalIron = Math.round(this.foodEntries.reduce((s, i) => s + (Number(i.iron) || 0), 0) * 10) / 10;
                    this.totalVitaminC = Math.round(this.foodEntries.reduce((s, i) => s + (Number(i.vitaminC) || 0), 0) * 10) / 10;
                },

                getProgressPercentage() {
                    return this.dailyTarget > 0 ? Math.round((this.totalCalories / this.dailyTarget) * 100) : 0;
                },

                getRemainingCalories() {
                    return this.dailyTarget - this.totalCalories;
                },

                openAddFoodModal(mode) {
                    this.addMode = mode || 'search';
                    this.showAddModal = true;
                    this.selectedFood = null;
                    this.refreshSearchResults();
                },

                openSettingsModal() {
                    this.showSettingsModal = true;
                },

                showToast(message, icon = '✅') {
                    this.toast = { show: true, message, icon };
                    setTimeout(() => { this.toast.show = false; }, 3000);
                }
            };
        }
    