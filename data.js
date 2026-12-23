// Synthetic data. Every shop, person, phone number and figure here is made up.
const TERMS_MONTHS = 2; // 60-day credit terms
const ITEMS = {
  banarasi:  { name: 'Banarasi silk-blend saree', short: 'Banarasi sarees', rate: 2200, stock: 120 },
  cotton:    { name: 'Printed cotton saree', short: 'cotton sarees', rate: 650, stock: 400 },
  dress:     { name: 'Dress material set', short: 'dress sets', rate: 950, stock: 200 },
  kurti:     { name: 'Rayon kurti', short: 'kurtis', rate: 420, stock: 600 },
  georgette: { name: 'Georgette saree', short: 'georgette sarees', rate: 1100, stock: 150 },
};
// invoices = [amount, days paid beyond terms]; monthly = average monthly purchase; payments = recent receipts
const SHOPS = {
  laxmi: { name:'Laxmi Saree Centre', town:'Navsari', person:'Bharat bhai', since:2021, due:84000, overdue:52000, oldestDays:48, lastPaidDays:19, monthly:50000,
    invoices:[[40000,20],[35000,30],[45000,22],[30000,25],[50000,24],[50000,23]], payments:[30000,25000,30000,35000,30000,30000], promisesMade:6, promisesKept:5 },
  radhe: { name:'Radhe Garments', town:'Valsad', person:'Nilesh bhai', since:2022, due:42000, overdue:12000, oldestDays:22, lastPaidDays:11, monthly:35000,
    invoices:[[30000,8],[40000,10],[30000,9]], payments:[15000,18000,20000,18000,22000], promisesMade:4, promisesKept:3 },
  gayatri: { name:'Gayatri Fashion', town:'Bardoli', person:'Mukesh bhai', since:2020, due:92000, overdue:71000, oldestDays:84, lastPaidDays:37, monthly:84000,
    invoices:[[60000,45],[50000,60],[40000,50]], payments:[15000,20000,10000,25000,20000], promisesMade:5, promisesKept:1 },
  sai: { name:'Shree Sai Dresses', town:'Vapi', person:'Kiran ben', since:2019, due:18000, overdue:0, oldestDays:12, lastPaidDays:8, monthly:45000,
    invoices:[[45000,0],[40000,3],[50000,2]], payments:[30000,42000,25000,36000,30000,28000], promisesMade:3, promisesKept:3 },
  jaiambe: { name:'Jai Ambe Cloth Store', town:'Vyara', person:'Dinesh bhai', since:2021, due:135000, overdue:135000, oldestDays:140, lastPaidDays:96, monthly:55000,
    invoices:[[55000,70],[50000,85],[60000,72]], payments:[25000,30000,20000,25000], promisesMade:4, promisesKept:1 },
  om: { name:'Om Collection', town:'Ankleshwar', person:'Sanjay bhai', since:2026, due:0, overdue:0, oldestDays:0, lastPaidDays:null, monthly:0,
    invoices:[], payments:[], promisesMade:0, promisesKept:0 },
};
// WhatsApp orders the owner has shared, with a saved reading used when no AI is reachable
const ORDERS = [
  { id:'o1', shop:'laxmi', time:'10:12', text:'Rakesh bhai, 40 piece Banarasi silk bhej do jaldi, shaadi season hai. Friday ko 25 hazaar bhej dunga purane hisaab mein.',
    saved:{ item:'banarasi', qty:40, offer:25000, offerWhen:'Friday', promise:null, note:'Wedding season, wants it quickly', confidence:'high' } },
  { id:'o2', shop:'radhe', time:'09:47', text:'80 kurti chahiye, mix size. Kal tak nikal sakte ho?',
    saved:{ item:'kurti', qty:80, offer:null, offerWhen:null, promise:null, note:'Mixed sizes, wants dispatch by tomorrow', confidence:'high' } },
  { id:'o3', shop:'gayatri', time:'Yesterday', text:'Bhai 60 dress material set bhejna. Paisa ka tension mat lo, is baar 100% clear karunga.',
    saved:{ item:'dress', qty:60, offer:null, offerWhen:null, promise:'Says he will clear everything this time, with no figure or date', note:'', confidence:'high' } },
  { id:'o4', shop:'sai', time:'Yesterday', text:'Namaste, 30 printed cotton saree bhej dijiye, wahi wale design.',
    saved:{ item:'cotton', qty:30, offer:null, offerWhen:null, promise:null, note:'Same designs as last time', confidence:'high' } },
  { id:'o5', shop:'jaiambe', time:'Mon', text:'25 georgette saree urgent. Payment Sankranti ke baad.',
    saved:{ item:'georgette', qty:25, offer:null, offerWhen:null, promise:'Will pay after Sankranti (mid-January), with no figure', note:'Marked urgent', confidence:'high' } },
  { id:'o6', shop:'om', time:'Mon', text:'Hello ji, naya dukaan khola hai. 50 kurti credit pe mil sakta hai?',
    saved:{ item:'kurti', qty:50, offer:null, offerWhen:null, promise:null, note:'New shop asking for credit', confidence:'high' } },
];
