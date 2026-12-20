// NectarFusions holiday collection SKUs. Stock and final pricing are enforced by Postgres.
export const HOLIDAY_COLLECTIONS = [
  {
    "key": "gift-collection-tea",
    "title": "Tea Lovers",
    "flavors": [
      "Lemon",
      "Elderberry",
      "Madagascar Vanilla",
      "Original Raw Honey",
      "Raspberry",
      "Ceylon Cinnamon"
    ],
    "description": "Make every cozy cup a little sweeter, from bright citrus tea to soothing evening blends.",
    "image": "/images/gifts/holiday-collection-tea.webp"
  },
  {
    "key": "gift-collection-coffee",
    "title": "Coffee Lovers",
    "flavors": [
      "Madagascar Vanilla",
      "Ceylon Cinnamon",
      "Espresso",
      "Gingerbread",
      "Raspberry",
      "Original Raw Honey"
    ],
    "description": "From the first morning coffee to a festive homemade latte, discover six delicious ways to sweeten your favorite brew.",
    "image": "/images/gifts/holiday-collection-coffee.webp"
  },
  {
    "key": "gift-collection-bbq",
    "title": "BBQ Lovers",
    "flavors": [
      "Applewood Smoked",
      "Original Raw Honey",
      "Smoked Chipotle",
      "Lime Jalapeño",
      "Lemon",
      "Peach"
    ],
    "description": "Sweet, smoky and bright flavors for glazes, marinades, grilled favorites, and homemade BBQ sauces.",
    "image": "/images/gifts/holiday-collection-bbq.webp"
  },
  {
    "key": "gift-collection-sweet-heat",
    "title": "Sweet Heat",
    "flavors": [
      "Lime Jalapeño",
      "Thai Hot Pepper",
      "Dragon Fruit",
      "Applewood Smoked",
      "Original Raw Honey",
      "Raspberry"
    ],
    "description": "A little sweet, a little heat. Try these bold honeys on pizza, wings, cheese boards, and more.",
    "image": "/images/gifts/holiday-collection-sweet-heat.webp"
  }
];
export const HOLIDAY_COLLECTION_IDS = new Set(HOLIDAY_COLLECTIONS.map(c => c.key));
export const holidayCollection = id => HOLIDAY_COLLECTIONS.find(c => c.key === id);
export const holidayCollectionCount = items => items.reduce((n,item) => HOLIDAY_COLLECTION_IDS.has(item.size_id) ? n + item.qty : n, 0);
export const HOLIDAY_COLLECTION_PRICE = 25;
// Preserve discounts on previously placed $30 orders only. New collections have no bundle discount.
export const legacyHolidayCollectionDiscountCents = items => Math.floor(holidayCollectionCount(items.filter(item => Number(item.unit_cents) === 3000)) / 2) * 500;
