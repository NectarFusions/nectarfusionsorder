// NF MY NECTARFUSIONS V8
import { Fragment } from "react";
import { useState, useMemo, useEffect, useLayoutEffect, useCallback, useRef } from "react";
import * as api from "./lib/api";
import { MarketProductSearch } from "./components/MarketProductSearch";
import { MarketBundle, MarketFavorites, MarketServingIdeas } from "./components/MarketSalesExtras";
import { buildHoneyClubFulfillmentEntries, getUpcomingFulfillmentEntries } from "./lib/honeyClubFulfillment";
import { getPartnerStoreCartCount } from "./lib/partnerStoreCart";
import PartnerPage from "./pages/PartnerPage";
import PartnerPortalPage from "./pages/PartnerPortalPage";
import WhiteLabelOrdering from "./pages/WhiteLabelOrdering";
import MyNectarFusionsPage from "./pages/MyNectarFusionsPage";
import AdminPartnerManagement from "./pages/AdminPartnerManagement";
import AdminPartnerEvents from "./pages/AdminPartnerEvents";
import AdminPartnerResources from "./pages/AdminPartnerResources";
import AdminPartnerCommerce from "./pages/AdminPartnerCommerce";
import MarketConfirmationPage from "./pages/MarketConfirmationPage";
import ReviewsPage, { HONEY_HIVE_URL, ReviewHomeCard, MarketBeeRating } from "./pages/ReviewsPage";
import AdminReviewsPanel from "./pages/AdminReviewsPanel";
import AdminFlavorRequestsPanel from "./pages/AdminFlavorRequestsPanel";
import AdminLotTracking from "./pages/AdminLotTracking";
import AdminShippingLabels from "./pages/AdminShippingLabels";
import AdminNewsletterStudio from "./pages/AdminNewsletterStudio";
import AdminCustomerAccounts from "./pages/AdminCustomerAccounts"; // nf-my-accounts-v11
import AdminPastCustomers from "./pages/AdminPastCustomers";
import AdminPaymentNudge from "./pages/AdminPaymentNudge"; // nf-payment-nudge-v12
import AdminHoneyClubBillingCalendar from "./pages/AdminHoneyClubBillingCalendar"; // nf-honey-club-billing-calendar-v13 nf-honey-club-billing-review-v13-1
import AdminOrderDeliveryButton from "./pages/AdminOrderDeliveryButton";
// nf-fulfillment-message-timeline-v9: persistent stage results; simulated in local preview.
import AdminFulfillmentTimeline from "./components/AdminFulfillmentTimeline";
import SpecialEventOrderPage from "./pages/SpecialEventOrderPage";
import GiftsPage, { GiftsHomepageFeature } from "./pages/GiftsPage";
import BulkHoneyPage, { JarReturnCheckout } from "./pages/BulkHoneyPage";

/* ============================================================
   NECTARFUSIONS — ORDER SYSTEM
   All prices, stock rules, delivery rules and the cancellation
   window are enforced in Postgres. This file only asks.
   ============================================================ */

const TYPES = [
  { id: "regular", name: "Regular", tagline: "Pourable",
    what: "Raw liquid honey, exactly as it comes from the hive. Golden, glossy, and it drizzles.",
    use: "Tea, coffee, drizzling over cheese or cornbread, cooking — anywhere you want it to run.",
    note: "Regular honey will eventually crystallize and turn cloudy. That's proof it's real. Set the sealed jar in warm water for ten minutes and it clears right up." },
  { id: "spun", name: "Spun", tagline: "Spreadable",
    what: "The same honey, crystallized on purpose. We control it so the crystals stay microscopic — the result is thick, silky and pale. Some people call it creamed or whipped honey.",
    use: "Toast, biscuits, bagels, warm rolls. Anything you'd butter. It won't drip off the knife.",
    note: "Spun honey never turns grainy, because it's already crystallized in the smoothest way possible. It stays spreadable straight from the pantry." },
];

const CADENCES = [
  { id: "2mo", label: "Every 2 months", note: "Recommended — honey lasts" },
  { id: "1mo", label: "Every month", note: "For heavy users" },
];

const CONTACT = { email: "info@nectar-fusions.com", phone: "(989) 941-6385" };
// Gift-bear SKU prices and inventory are always resolved by Supabase, not browser input.
// Gift SKUs share the existing server-priced sizes but have flavor-specific stock.
// Both 6 oz versions are $16; the 13 oz raw version is $24.
const GIFT_VARIANTS = [
  { key: "bear13", sizeId: "gift-bear-13oz", flavorName: "original" },
  { key: "bear6", sizeId: "gift-bear-6oz", flavorName: "original" },
  { key: "bear6cranberry", sizeId: "gift-bear-6oz", flavorName: "wild cranberry" },
];
const GIFT_SIZE_IDS = new Set(GIFT_VARIANTS.map((item) => item.sizeId));
const TIN_VARIANTS = [
  { key: "gift-tin-red-tartan", sizeId: "gift-tin-red-tartan", flavorName: "original" },
  { key: "gift-tin-winter-holly", sizeId: "gift-tin-winter-holly", flavorName: "original" },
  { key: "gift-tin-candy-cane-green", sizeId: "gift-tin-candy-cane-green", flavorName: "original" },
];
const TIN_SIZE_IDS = new Set(TIN_VARIANTS.map(item => item.sizeId));
const GLOBE_VARIANTS = ["snowman","gingerbread","dog","santa","nutcracker"].map(id=>({key:"gift-globe-"+id,sizeId:"gift-globe-"+id,flavorName:"original"}));
const GLOBE_SIZE_IDS = new Set(GLOBE_VARIANTS.map(item=>item.sizeId));
const GLOBE_CARDS = ["Peace","Merry Christmas","Merry and Bright","Gold Bow"];
const validGlobeCard = value=>GLOBE_CARDS.includes(value);
// nf-6lb-only-top5-shared-pool-v1: Half-gallons only. Infused flavor choices
// share ONE counted 3-jar SKU through the checkout-only inactive flavor.
const BULK_SKUS = [
  { sizeId: "bulk-6lb-original", raw: true },
  { sizeId: "bulk-6lb-infused", raw: false },
];
const BULK_SIZE_IDS = new Set(BULK_SKUS.map((item) => item.sizeId));
const BULK_INFUSED_POOL_NAME = "Bulk Infused Selection";
const BULK_FEATURED_FLAVORS = ["Pumpkin Spice", "Cinnamon", "Chipotle", "Espresso", "Hot Thai Chili"];
const isAllowedBulkFlavor = (sizeId, name) => {
  const normalized = String(name || "").trim().toLowerCase();
  return sizeId === "bulk-6lb-original" ? normalized === "original"
    : sizeId === "bulk-6lb-infused" ? normalized === BULK_INFUSED_POOL_NAME.toLowerCase()
    : false;
};
// nf-gift-personalized-tags-v1: Keep gift presentation distinct per cart line.
const giftTagText = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const giftTagIsValid = (value) => {
  const tag = giftTagText(value);
  return tag.length > 0 && tag.length <= 80 && tag.split(" ").length <= 5;
};
const validBearPresentation = (item) => ["Red","Green"].includes(item?.bearMug) &&
  ["White","Gold","Red","Green"].includes(item?.bearBow) && ["Red","Gold"].includes(item?.bearRibbon);
const bearPresentationKey = item => validBearPresentation(item) ? [item.bearMug,item.bearBow,item.bearRibbon].join("|") : "";
const bearPresentationLabel = item => validBearPresentation(item) ? `${item.bearMug} mug · ${item.bearBow} bow · ${item.bearRibbon} ribbon` : "";
const giftCartVariantKey = (item) => [
  bearPresentationKey(item), item.globeCard || "",
  item.flavor_id, item.size_id, item.type, item.marketScanned?"market-scan":"standard", item.marketLotId||"",
  item.pairRole || (item.boxed ? `boxed:${giftTagText(item.giftTag)}` : item.bulkFlavorName ? `bulk:${item.bulkFlavorName}` :
    item.giftWrap === true ? `gift:${giftTagText(item.giftTag)}` : "standard"),
].join("|");
const isAllowedGiftFlavor = (sizeId, name) => GIFT_VARIANTS.some(
  (variant) => variant.sizeId === sizeId && variant.flavorName === String(name ?? "").trim().toLowerCase()
);
/* Default homepage hero image used until an Admin replacement is saved. */
const HERO_IMAGE = "/nf-hero-product.png";

const c = {
  gold: "#F7C41C", amber: "#E69B00", black: "#111111", white: "#F5EFE7",
  brown: "#7B5821", darkBrown: "#4A3313", cocoa: "#1B1005", tan: "#9A8D79",
  orange: "#FF7A1A", red: "#FF3B30", sky: "#24A0ED",
};

const money = (n) => `$${Number(n).toFixed(2)}`;

const FLAVOR_IMAGE_FALLBACKS = {
  "blueberry": "/flavors/blueberry.png",
  "cinnamon": "/flavors/cinnamon.png",
  "cranberry": "/flavors/cranberry.png",
  "wild cranberry": "/flavors/cranberry.png",
  "dragon fruit": "/flavors/dragon-fruit.png",
  "dragonfruit": "/flavors/dragon-fruit.png",
  "elderberry": "/flavors/elderberry.png",
  "jalapeño lime": "/flavors/jalapeno-lime.png",
  "jalapeno lime": "/flavors/jalapeno-lime.png",
  "lime jalapeño": "/flavors/jalapeno-lime.png",
  "lime jalapeno": "/flavors/jalapeno-lime.png",
  "lemon": "/flavors/lemon.png",
  "madagascar vanilla": "/flavors/madagascar-vanilla.png",
  "natural raw": "/flavors/natural-raw.png",
  "raw": "/flavors/natural-raw.png",
  "passion fruit": "/flavors/passion-fruit.png",
  "passionfruit": "/flavors/passion-fruit.png",
  "peach": "/flavors/peach.png",
  "peaches": "/flavors/peach.png",
  "pomegranate": "/flavors/pomegranate.png",
  "raspberry": "/flavors/raspberry.png",
  "smokey chipotle": "/flavors/smokey-chipotle.png",
  "smoky chipotle": "/flavors/smokey-chipotle.png",
  "smoked chipotle": "/flavors/smokey-chipotle.png",
  "strawberry": "/flavors/strawberry.png",
  "thai hot pepper": "/flavors/thai-hot-pepper.png",
  "hot thai pepper": "/flavors/thai-hot-pepper.png",
};

const flavorImage = (flavor) =>
  flavor.image_url ||
  FLAVOR_IMAGE_FALLBACKS[String(flavor.name || "").trim().toLowerCase()] ||
  null;

const DAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const parseDay = (s) => { const [y,m,d] = s.split("-").map(Number); return new Date(y, m-1, d); };
const fmt = (d) => `${DAYS[d.getDay()]} · ${MONTHS[d.getMonth()]} ${d.getDate()}`;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;

const DELIVERY_TIME_ZONE = "America/Detroit";
const DEFAULT_SAME_DAY_LEAD_MINUTES = 120;

function deliveryClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: DELIVERY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const values = Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)])
  );

  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
  };
}

function sameDayLeadMinutes(zone) {
  const configured = Number(zone?.same_day_lead_minutes);
  return Number.isFinite(configured) && configured >= 0
    ? configured
    : DEFAULT_SAME_DAY_LEAD_MINUTES;
}

function sameDayCutoffMinutes(zone) {
  const deliveryStartHour = Number(zone?.cutoff_hour);
  if (!Number.isFinite(deliveryStartHour)) return 0;
  return Math.max(
    0,
    Math.round(deliveryStartHour * 60) - sameDayLeadMinutes(zone)
  );
}

function clockLabel(totalMinutes) {
  const safe = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hour24 = Math.floor(safe / 60);
  const minute = safe % 60;
  const suffix = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

function leadTimeLabel(minutes) {
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  return `${minutes} minutes`;
}

function deliveryAvailability(zone, blocked, count = 6, now = new Date()) {
  const out = [];
  const clock = deliveryClock(now);
  const currentMinutes = clock.hour * 60 + clock.minute;
  const cutoffMinutes = sameDayCutoffMinutes(zone);
  const leadMinutes = sameDayLeadMinutes(zone);
  const start = new Date(clock.year, clock.month - 1, clock.day, 12);
  const todayIsScheduled =
    zone.days.includes(start.getDay()) &&
    !blocked.includes(iso(start));
  const sameDayOpen =
    todayIsScheduled &&
    zone.same_day_ok === true &&
    currentMinutes < cutoffMinutes;

  for (let i = 0; out.length < count && i < 60; i += 1) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);

    if (!zone.days.includes(d.getDay())) continue;
    if (blocked.includes(iso(d))) continue;
    if (i === 0 && !sameDayOpen) continue;

    out.push(d);
  }

  return {
    slots: out,
    sameDayClosed:
      todayIsScheduled &&
      zone.same_day_ok === true &&
      currentMinutes >= cutoffMinutes,
    nextAvailable: out[0] ?? null,
    cutoffMinutes,
    leadMinutes,
  };
}

const Logo = ({ size = 72 }) => (
  <img
    src="/logo.png"
    alt="NectarFusions"
    width={size}
    height={size}
    loading="eager"
    decoding="sync"
    draggable="false"
    style={{ width: size, height: size, objectFit: "contain", flexShrink: 0, display: "block" }}
  />
);


const SocialLinks = ({ compact = false }) => {
  const iconSize = compact ? 18 : 21;
  const buttonSize = compact ? 38 : 44;

  const links = [
    {
      name: "Facebook",
      href: "https://www.facebook.com/NectarFusions/",
      icon: (
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M13.5 22v-8h2.8l.42-3.2H13.5V8.75c0-.93.26-1.56 1.6-1.56h1.72V4.33c-.3-.04-1.32-.13-2.5-.13-2.47 0-4.16 1.51-4.16 4.28v2.32H7.36V14h2.8v8h3.34Z" />
        </svg>
      ),
    },
    {
      name: "Instagram",
      href: "https://www.instagram.com/nectarfusions_honey/",
      icon: (
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="5" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="12" r="4.25" stroke="currentColor" strokeWidth="2" />
          <circle cx="17.4" cy="6.7" r="1.15" fill="currentColor" />
        </svg>
      ),
    },
  ];

  return (
    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 9 }}>
      {links.map((link) => (
        <a
          key={link.name}
          href={link.href}
          target="_blank"
          rel="noreferrer"
          aria-label={`Follow NectarFusions on ${link.name}`}
          title={link.name}
          style={{
            width: buttonSize,
            height: buttonSize,
            borderRadius: "50%",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            color: c.darkBrown,
            background: "#FFF9ED",
            border: "1px solid #DDBB73",
            boxShadow: "0 5px 14px rgba(74,51,19,.10)",
            textDecoration: "none",
          }}
        >
          {link.icon}
        </a>
      ))}
    </div>
  );
};

/* TEXTURE ICON SHAPES — DROP, TOAST, QUESTION */
/* TEXTURE ICON SHAPES — DROP, TOAST, QUESTION */
const RegularTextureIcon = ({
  size = 36,
  color = "#147FBE",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M32 8C32 8 16.5 27 16.5 40.5C16.5 49.1 23.4 56 32 56C40.6 56 47.5 49.1 47.5 40.5C47.5 27 32 8 32 8Z"
      fill={color}
      opacity=".14"
    />
    <path
      d="M32 8C32 8 16.5 27 16.5 40.5C16.5 49.1 23.4 56 32 56C40.6 56 47.5 49.1 47.5 40.5C47.5 27 32 8 32 8Z"
      stroke={color}
      strokeWidth="3.4"
      strokeLinejoin="round"
    />
    <path
      d="M24.5 41C24.5 36.4 26.5 31.6 31.1 25.6"
      stroke={color}
      strokeWidth="3"
      strokeLinecap="round"
      opacity=".55"
    />
  </svg>
);

const SpunTextureIcon = ({
  size = 36,
  color = "#147FBE",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M15 50V30.5C15 22.5 21.5 16 29.5 16H34.5C42.5 16 49 22.5 49 30.5V50H15Z"
      fill={color}
      opacity=".10"
    />
    <path
      d="M15 50V30.5C15 22.5 21.5 16 29.5 16H34.5C42.5 16 49 22.5 49 30.5V50H15Z"
      stroke={color}
      strokeWidth="3.2"
      strokeLinejoin="round"
    />
    <path
      d="M23 35C26 30.9 29.6 29 33.7 29C39 29 43 32.1 43 36.1C43 39.3 40.2 41.6 36.8 42C33.5 42.4 30.5 40.9 30.5 38.5C30.5 36.7 32.2 35.3 34.5 35.3"
      stroke={color}
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M20.5 51.5H43.5"
      stroke={color}
      strokeWidth="3.2"
      strokeLinecap="round"
    />
  </svg>
);

const NotSureTextureIcon = ({
  size = 36,
  color = "#147FBE",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M22.5 24.5C22.5 17.6 27.6 13 34.8 13C41.8 13 47 17.4 47 23.8C47 28.5 44.6 31.3 39.7 34.5C35.7 37.1 34.2 39.2 34.2 42.5V44"
      stroke={color}
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle
      cx="34.2"
      cy="52"
      r="3"
      fill={color}
    />
  </svg>
);

const HoneyJarProgress = ({ filled = 0, total = 3, size = 72 }) => {
  const safeTotal = Math.max(1, total);
  const ratio = Math.max(0, Math.min(1, filled / safeTotal));
  const honeyHeight = 42 * ratio;
  const honeyY = 72 - honeyHeight;

  return (
    <div style={{ display: "grid", justifyItems: "center", gap: 4, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox="0 0 84 84" fill="none" aria-hidden="true">
        <defs>
          <clipPath id="bundle-jar-clip">
            <path d="M25 24h34l4 8v34c0 6-5 11-11 11H32c-6 0-11-5-11-11V32l4-8Z" />
          </clipPath>
          <linearGradient id="bundle-honey-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFD95A" />
            <stop offset="100%" stopColor="#E69B00" />
          </linearGradient>
        </defs>

        <rect x="27" y="13" width="30" height="9" rx="3" fill="#FFF7DF" stroke="#FFFFFF" strokeWidth="3" />
        <path d="M25 24h34l4 8v34c0 6-5 11-11 11H32c-6 0-11-5-11-11V32l4-8Z"
          fill="rgba(255,255,255,.18)" stroke="#FFFFFF" strokeWidth="3" />

        <g clipPath="url(#bundle-jar-clip)">
          <rect x="18" y={honeyY} width="48" height={honeyHeight} fill="url(#bundle-honey-fill)" />
          {ratio > 0 && (
            <path d={`M18 ${honeyY + 2} C28 ${honeyY - 2}, 38 ${honeyY + 6}, 48 ${honeyY + 1} C56 ${honeyY - 2}, 62 ${honeyY + 3}, 66 ${honeyY + 1}`}
              stroke="#FFE88A" strokeWidth="3" fill="none" opacity=".9" />
          )}
        </g>

        <path d="M29 40h26" stroke="rgba(255,255,255,.6)" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <div style={{ color: "#FFFFFF", fontSize: 16, fontWeight: 900, letterSpacing: ".03em" }}>
        {filled}/{safeTotal}
      </div>
    </div>
  );
};

const LockedBundleIcon = ({ size = 62 }) => (
  <svg width={size} height={size} viewBox="0 0 84 84" fill="none" aria-hidden="true">
    <rect x="25" y="17" width="34" height="9" rx="3"
      stroke="#FFFFFF" strokeWidth="3" />
    <path
      d="M23 29h38l4 8v30c0 5.5-4.5 10-10 10H29c-5.5 0-10-4.5-10-10V37l4-8Z"
      stroke="#FFFFFF"
      strokeWidth="3"
      fill="rgba(255,255,255,.08)"
    />
    <path
      d="M30 49l9 9 16-20"
      stroke="#FFF4B8"
      strokeWidth="6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const ClubBenefitIcon = ({ kind }) => {
  const paths = {
    delivery: (
      <>
        <path d="M5 8h10v9H5z" />
        <path d="M15 11h3l3 3v3h-6z" />
        <circle cx="9" cy="19" r="2" />
        <circle cx="18" cy="19" r="2" />
      </>
    ),
    bonus: (
      <>
        <rect x="5" y="8" width="14" height="11" rx="2" />
        <path d="M12 8v11M5 12h14M9 8c-2.5 0-3.5-3 0-3 2 0 3 3 3 3M15 8c2.5 0 3.5-3 0-3-2 0-3 3-3 3" />
      </>
    ),
    locked: (
      <>
        <rect x="6" y="10" width="12" height="10" rx="2" />
        <path d="M9 10V7a3 3 0 0 1 6 0v3M12 14v3" />
      </>
    ),
    first: (
      <>
        <path d="M12 3l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8z" />
      </>
    ),
    skip: (
      <>
        <path d="M5 12a7 7 0 1 0 2-5" />
        <path d="M5 4v5h5M10 9l7 7" />
      </>
    ),
  };

  return (
    <span className="nf-club-benefit-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round">
        {paths[kind]}
      </svg>
    </span>
  );
};

/* --- private customer deep links --- */
const TOKEN_RE = /^\/order\/([0-9a-f-]{36})\/?$/i;
const CLUB_TOKEN_RE = /^\/club\/([0-9a-f-]{36})\/?$/i;
const PARTNER_LOGIN_RE = /^\/partner\/login\/?$/i;
const MY_NECTARFUSIONS_RE = /^\/my\/?$/i;

const PUBLIC_VIEW_PATHS = Object.freeze({
  shop: "/",
  gifts: "/gifts",
  bulkHoney: "/bulk-honey",
  holidayGifts: "/gifts/holiday",
  businessGifts: "/gifts/business",
  whiteLabel: "/white-label",
  subscribe: "/honey-club",
  eventGateway: "/special-events",
  events: "/special-events/order",
  partner: "/partner",
  find: "/find-us",
  reviews: "/reviews",
  about: "/about",
  help: "/order-help",
  policy: "/policies",
  login: "/admin/login",
  admin: "/admin",
});

const PUBLIC_PATH_VIEWS = Object.freeze(
  Object.fromEntries(
    Object.entries(PUBLIC_VIEW_PATHS).map(([viewName, routePath]) => [
      routePath,
      viewName,
    ])
  )
);

const SEO_ORIGIN = "https://nectar-fusions.com";

const SEO_BY_VIEW = Object.freeze({
  shop: {
    title: "NectarFusions | Michigan Raw & Infused Honey",
    description:
      "Shop Michigan raw unfiltered honey and small-batch infused honey from NectarFusions. Real ingredients, cold-infused flavors, gifts, Honey Club, and more.",
    image: "/nectarfusions-honey-hero.webp",
  },
  bulkHoney: {
    title: "Bulk Michigan Honey & Jar Return Rewards | NectarFusions",
    description: "Shop NectarFusions 3 lb and half-gallon Michigan honey. Earn eligible $2 or $4 jar return credits on qualifying same-size honey purchases.",
    image: "/nectarfusions-honey-hero.webp",
  },
  gifts: {
    title: "Gifts & Honey Gift Sets | NectarFusions Michigan",
    description: "Shop premium raw Michigan honey gifts, gently strained to retain naturally occurring pollen. Explore holiday honey bears, custom gifts, and business gifting.",
    image: "/images/gifts/honey-bears-together.jpg",
  },
  holidayGifts: {
    title: "Holiday Honey Gifts | NectarFusions Michigan",
    description: "Shop 6 oz and 13 oz premium raw Michigan honey bear gifts for $16 and $24. Add to your cart and checkout securely with Square.",
    image: "/images/gifts/honey-bear-gift-wrapped.jpg",
  },
  businessGifts: {
    title: "Business Honey Gifts & Private Label | NectarFusions",
    description: "Explore corporate honey gifting, custom labels, and private-label honey inquiries with NectarFusions Michigan.",
    image: "/images/partner-gift-hexagonal.jpg",
  },
  subscribe: {
    title: "Honey Club | Michigan Honey Subscription | NectarFusions",
    description:
      "Join the NectarFusions Honey Club for recurring Michigan honey, flavor discovery, member benefits, and convenient fulfillment.",
    image: "/nf-drizzle.png",
  },
  eventGateway: {
    title: "Honey Favors & Event Gifts | NectarFusions",
    description:
      "Plan NectarFusions honey favors and gifts for weddings, showers, celebrations, community events, and business events.",
    image: "/images/partner-gift-bear-2oz.jpg",
  },
  events: {
    title: "Wedding Honey Favors & Event Honey | NectarFusions",
    description:
      "Order 2 oz Michigan honey favors for weddings, showers, parties, and celebrations. Choose 25, 50, or 100 favors or build a custom quantity.",
    image: "/images/partner-gift-hexagonal.jpg",
  },
  partner: {
    title: "Wholesale & Retail Honey Partner Program | NectarFusions",
    description:
      "Partner with NectarFusions for retail, foodservice, business gifting, or Hive Partner opportunities through one Michigan honey partner account.",
    image: "/logo.png",
  },
  find: {
    title: "Find NectarFusions Honey in Michigan | Markets & Retailers",
    description:
      "Find NectarFusions Michigan honey at current markets, retail partners, and local purchasing locations.",
    image: "/nectarfusions-honey-hero.webp",
  },
  reviews: {
    title: "NectarFusions Honey Reviews | Michigan Raw & Infused Honey",
    description:
      "Read customer reviews and experiences with NectarFusions raw Michigan honey and infused honey flavors.",
    image: "/nf-bundles.png",
  },
  about: {
    title: "About NectarFusions | Michigan Specialty Honey",
    description:
      "NectarFusions is a Michigan-based specialty honey company specializing in raw, locally sourced Michigan honey and handcrafted honey infusions made with real fruits, herbs, and spices. Based in Coleman, Michigan, the company offers a growing collection of natural, fruit-infused, spicy, and specialty honeys for everyday use, gifting, retail, and wholesale distribution.",
    image: "/nf-founders.png",
  },
  help: {
    title: "Order Help & FAQ | NectarFusions",
    description:
      "Get help with a NectarFusions order and find answers to common questions about ordering, fulfillment, honey, and customer support.",
    image: "/logo.png",
  },
  policy: {
    title: "Policies | NectarFusions",
    description:
      "Review NectarFusions ordering, fulfillment, cancellation, delivery, and customer policies.",
    image: "/logo.png",
  },
});

const setSeoMeta = (attribute, key, content) => {
  let tag = document.head.querySelector(`meta[${attribute}="${key}"]`);

  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attribute, key);
    document.head.appendChild(tag);
  }

  tag.setAttribute("content", content);
};

const normalizePublicPath = (pathname = "/") => {
  const clean = String(pathname || "/").split("?")[0].split("#")[0];
  if (clean === "/") return "/";
  return clean.replace(/\/+$/, "") || "/";
};

const publicViewFromUrl = () =>
  /^\/market\/?$/.test(window.location.pathname) ? "shop" : PUBLIC_PATH_VIEWS[
    normalizePublicPath(window.location.pathname)
  ] || null;

const publicPathForView = (viewName) =>
  PUBLIC_VIEW_PATHS[viewName] || null;

const tokenFromUrl = () =>
  (window.location.pathname.match(TOKEN_RE) || [])[1] || null;

const clubTokenFromUrl = () =>
  (window.location.pathname.match(CLUB_TOKEN_RE) || [])[1] || null;

const partnerLoginFromUrl = () =>
  PARTNER_LOGIN_RE.test(window.location.pathname);

const myNectarFusionsFromUrl = () =>
  MY_NECTARFUSIONS_RE.test(window.location.pathname);


const specialEventReturnFromUrl = () => {
  try {
    return (
      new URLSearchParams(window.location.search).get("special-event") ===
      "submitted"
    );
  } catch {
    return false;
  }
};

const pushPartnerLoginUrl = () =>
  window.history.pushState(
    { view: "partnerPortal" },
    "",
    "/partner/login"
  );

const pushMyNectarFusionsUrl = () =>
  window.history.pushState(
    { view: "myNectarFusions" },
    "",
    "/my"
  );

const pushOrderUrl = (token) =>
  window.history.pushState({}, "", `/order/${token}`);

const pushHome = () =>
  window.history.pushState({}, "", "/");

export const orderUrl = (token) =>
  `${window.location.origin}/order/${token}`;

const Field = ({ value, onChange, placeholder, type, required = true, rows }) => {
  const filled = String(value || "").trim().length > 0;
  const cls = required ? (filled ? "done" : "needs") : "";
  return (
    <div className="field">
      {rows
        ? <textarea className={cls} rows={rows} placeholder={placeholder} value={value} onChange={onChange} />
        : <input className={cls} inputMode={type} placeholder={placeholder} value={value} onChange={onChange} />}
      {required && !rows && (filled
        ? <span className="ok" aria-hidden="true">✓</span>
        : <span className="req" aria-hidden="true">Required</span>)}
    </div>
  );
};

const CSS = `@import url('https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Montserrat:wght@400;500;600;700&family=Yellowtail&display=swap');
.nf *, .nf *::before, .nf *::after { box-sizing:border-box; }
.nf {
  font-family:'Montserrat',system-ui,sans-serif;
  background:
    radial-gradient(circle at 12% 2%, rgba(247,196,28,.09), transparent 27%),
    linear-gradient(180deg,#FBF6EE 0%,#F7F0E6 100%);
  color:${c.black};
  min-height:100vh;
  padding:0 0 146px;
  -webkit-font-smoothing:antialiased;
}
.nf-wrap { max-width:720px; margin:0 auto; padding:0 20px; }
.head {
  position:relative;
  overflow:hidden;
  background:${c.cocoa};
  border-bottom:1px solid rgba(247,196,28,.36);
  box-shadow:0 10px 32px rgba(27,16,5,.18);
}
.head::after {
  content:"";
  position:absolute;
  width:220px;
  height:220px;
  right:-90px;
  top:-120px;
  border-radius:50%;
  background:radial-gradient(circle,rgba(247,196,28,.18),transparent 68%);
  pointer-events:none;
}
.display { font-family:'Bebas Neue',Impact,sans-serif; letter-spacing:.015em; line-height:.94; margin:0; }
.script { font-family:'Yellowtail',cursive; }
.eyebrow { font-weight:700; font-size:10.5px; letter-spacing:.15em; text-transform:uppercase; color:${c.brown}; }
.card {
  background:rgba(255,255,255,.94);
  border:1px solid #E6D8C3;
  border-radius:15px;
  box-shadow:0 7px 22px rgba(74,51,19,.07);
}
.btn {
  font-family:'Montserrat',sans-serif;
  font-weight:650;
  cursor:pointer;
  border-radius:12px;
  border:1.5px solid #D6C09A;
  background:#FFF;
  color:${c.black};
  box-shadow:0 3px 10px rgba(74,51,19,.06);
  transition:transform .15s ease,border-color .15s,background .15s,box-shadow .15s;
}
.nf a.btn { text-decoration:none; }
.btn:hover { transform:translateY(-1px); border-color:${c.amber}; background:#FFFDF7; box-shadow:0 7px 18px rgba(74,51,19,.10); }
.btn:active { transform:translateY(0); }
.btn:focus-visible { outline:none; border-color:${c.amber}; box-shadow:0 0 0 4px rgba(247,196,28,.22); }
.btn.on {
  background:linear-gradient(145deg,#FFD95A 0%,${c.gold} 60%,#F0AE00 100%);
  border-color:#D99600;
  box-shadow:0 5px 14px rgba(230,155,0,.22),inset 0 1px 0 rgba(255,255,255,.55);
}
.btn.solid {
  background:linear-gradient(145deg,#FFD95A 0%,${c.gold} 55%,#E69B00 100%);
  color:${c.cocoa};
  border-color:#D28A00;
  box-shadow:0 5px 14px rgba(230,155,0,.24),inset 0 1px 0 rgba(255,255,255,.55);
}
.btn.solid:hover { background:linear-gradient(145deg,#FFE27A 0%,#F9C72A 55%,#EAA100 100%); border-color:#C98700; }
.btn.solid:disabled { background:#E7DCC9; color:#8C8271; border-color:#D3BF9B; cursor:not-allowed; box-shadow:none; transform:none; }
.btn.ghost { background:transparent; border-color:transparent; color:${c.brown}; box-shadow:none; }
.head .btn.ghost { color:#F4E7D2 !important; }
.head .btn.ghost:hover { background:rgba(255,255,255,.10); border-color:rgba(247,196,28,.28); }
.btn.danger { background:#FFF; border-color:${c.red}; color:${c.red}; box-shadow:none; }
.btn.danger:hover { background:${c.red}; color:#fff; }
.btn:disabled { opacity:.58; cursor:not-allowed; transform:none; }
.nf input,.nf textarea {
  font-family:'Montserrat',sans-serif;
  font-weight:500;
  width:100%;
  padding:14px 15px;
  background:#FFF;
  border:1.5px solid #CDB58D;
  border-radius:12px;
  color:${c.black};
  font-size:16px;
  box-shadow:inset 0 2px 4px rgba(74,51,19,.05);
  transition:border-color .15s,box-shadow .15s,background .15s;
}
.nf input:hover,.nf textarea:hover { border-color:${c.brown}; }
.nf input:focus,.nf textarea:focus { outline:none; border-color:${c.amber}; background:#FFFDF6; box-shadow:0 0 0 4px rgba(230,155,0,.18); }
.nf input::placeholder,.nf textarea::placeholder { color:#9A8D79; font-weight:500; }
.nf input.needs,.nf textarea.needs { border-color:${c.amber}; background:#FFFBF0; box-shadow:inset 3px 0 0 ${c.gold}; }
.nf input.done,.nf textarea.done { border-color:#8FA97B; background:#FCFDFA; }
.field { position:relative; }
.req { position:absolute; right:12px; top:50%; transform:translateY(-50%); pointer-events:none; font-size:10px; font-weight:700; letter-spacing:.1em; text-transform:uppercase; color:${c.amber}; }
.ok { position:absolute; right:12px; top:50%; transform:translateY(-50%); pointer-events:none; font-size:15px; font-weight:700; color:#6E8C58; }
.tag { font-weight:700; font-size:9px; letter-spacing:.1em; text-transform:uppercase; background:${c.orange}; color:#fff; padding:4px 7px; border-radius:999px; white-space:nowrap; }
.num { font-family:'Bebas Neue',sans-serif; letter-spacing:.06em; }
.pol h2 { font-family:'Bebas Neue',sans-serif; font-size:25px; margin:0 0 8px; color:${c.darkBrown}; }
.pol p { font-size:14.5px; line-height:1.65; margin:0 0 10px; }
.err { background:#FFF3F2; border:1.5px solid ${c.red}; color:#8A1F19; border-radius:12px; padding:13px 15px; font-size:13.5px; line-height:1.55; font-weight:500; box-shadow:0 4px 12px rgba(255,59,48,.08); }
.nf-brand-lockup { display:flex; align-items:center; gap:14px; min-width:0; }
.nf-brand-mark {
  width:74px;
  height:74px;
  flex:0 0 74px;
  border-radius:18px;
  padding:7px;
  background:#FFF9ED;
  border:1px solid rgba(247,196,28,.58);
  box-shadow:0 8px 22px rgba(0,0,0,.22);
}
.nf-brand-mark.small { width:48px; height:48px; flex-basis:48px; border-radius:13px; padding:5px; }
.nf-brand-title { color:#FFF; text-shadow:0 2px 10px rgba(0,0,0,.22); }
.nf-brand-tagline { display:flex; align-items:baseline; gap:7px; margin-top:5px; flex-wrap:wrap; }
.nf-brand-location { color:#CDBFA9 !important; }
.nf-club-card { background:linear-gradient(145deg,#FFFDF6 0%,#FFF7DD 100%) !important; border-color:#E8B522 !important; box-shadow:0 8px 24px rgba(230,155,0,.12); }
.nf-empty { margin-top:18px; padding:46px 20px !important; border:1px dashed #D7C39F; border-radius:16px; background:rgba(255,255,255,.45); }

.nf-hero-head {
  min-height:565px;
  background-image:url("/nectarfusions-honey-hero.webp");
  background-size:cover;
  background-position:center 14%;
  border-bottom:none;
  box-shadow:0 18px 42px rgba(27,16,5,.24);
}
.nf-hero-head::after { display:none; }
.nf-hero-overlay {
  position:absolute;
  inset:0;
  background:
    linear-gradient(90deg,rgba(18,12,8,.92) 0%,rgba(18,12,8,.78) 36%,rgba(18,12,8,.34) 70%,rgba(18,12,8,.18) 100%),
    linear-gradient(180deg,rgba(0,0,0,.18) 0%,rgba(0,0,0,.12) 40%,rgba(0,0,0,.46) 76%,rgba(0,0,0,.72) 100%);
}
.nf-hero-inner {
  position:relative;
  z-index:2;
  padding-top:22px;
  padding-bottom:118px;
}
.nf-hero-top {
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:18px;
}
.nf-hero-brand {
  display:flex;
  align-items:center;
  gap:12px;
}
.nf-hero-brand > img {
  filter:drop-shadow(0 4px 10px rgba(0,0,0,.32));
}
.nf-hero-wordmark {
  font-family:Georgia,"Times New Roman",serif;
  color:#F4D58A;
  font-size:31px;
  letter-spacing:.01em;
  text-shadow:0 2px 10px rgba(0,0,0,.42);
}
.nf-hero-wordmark span { color:#FFF3D6; }
.nf-hero-nav {
  display:flex;
  align-items:center;
  justify-content:flex-end;
  flex-wrap:wrap;
  gap:2px;
}
.nf-hero-copy {
  max-width:520px;
  margin-top:-8px;
}
.nf-hero-title {
  margin:0;
  max-width:520px;
  font-family:Georgia,"Times New Roman",serif;
  font-size:58px;
  font-weight:500;
  line-height:1.02;
  letter-spacing:-.025em;
  color:#FFFFFF;
  text-shadow:0 3px 18px rgba(0,0,0,.42);
}
.nf-hero-title span { color:#F7C41C; }
.nf-hero-subtitle {
  margin:18px 0 0;
  color:#F6ECDD;
  font-size:18px;
  font-weight:600;
  letter-spacing:.01em;
  text-shadow:0 2px 10px rgba(0,0,0,.35);
}
.nf-hero-cta {
  display:inline-flex;
  align-items:center;
  justify-content:center;
  gap:16px;
  margin-top:24px;
  padding:15px 24px;
  border-radius:999px;
  font-size:16px;
}
.nf-order-shell {
  position:relative;
  z-index:3;
  margin-top:-76px;
  padding-top:0 !important;
  padding-bottom:30px;
}
.nf-order-panel {
  background:linear-gradient(180deg,#FFF9F0 0%,#FBF4E9 100%);
  border:1px solid rgba(213,184,139,.72);
  border-radius:28px 28px 18px 18px;
  box-shadow:0 18px 42px rgba(74,51,19,.16);
  padding:22px 20px 26px;
}

@media (max-width:560px) {
  .nf-wrap { padding-left:15px; padding-right:15px; }
  .nf-brand-mark { width:66px; height:66px; flex-basis:66px; }
  .nf-brand-title { font-size:39px !important; }
  .nf-brand-tagline { gap:5px; }
  .head .nf-wrap { padding-top:14px !important; padding-bottom:18px !important; }
  .nf-hero-head { min-height:520px; background-position:60% 18%; }
  .nf-hero-inner { padding:16px 15px 104px !important; }
  .nf-hero-top { align-items:flex-start; }
  .nf-hero-brand { gap:8px; }
  .nf-hero-brand > img { width:48px !important; height:48px !important; }
  .nf-hero-wordmark { font-size:22px; }
  .nf-hero-nav { max-width:305px; }
  .nf-hero-nav .btn { padding:5px 7px !important; font-size:10px !important; }
  .nf-hero-copy { margin-top:62px; max-width:310px; }
  .nf-hero-title { font-size:42px; line-height:1.04; }
  .nf-hero-subtitle { font-size:15px; margin-top:15px; }
  .nf-hero-cta { margin-top:20px; padding:13px 20px; font-size:14.5px; }
  .nf-order-shell { margin-top:-58px; padding-left:10px; padding-right:10px; }
  .nf-order-panel { border-radius:24px 24px 16px 16px; padding:18px 12px 22px; }
}

/* Keep the hero/header in the normal document flow so it scrolls away with the page. */
.nf-hero-head {
  position: relative !important;
  top: auto !important;
  inset: auto !important;
  transform: none !important;
  background-attachment: scroll !important;
}
.nf-hero-top,
.nf-hero-inner {
  position: relative !important;
}


/* Keep only the top navigation visible while the hero image and headline scroll away. */
.nf-hero-head .nf-hero-top {
  position: fixed !important;
  top: 10px !important;
  left: 50% !important;
  right: auto !important;
  width: min(680px, calc(100% - 24px));
  transform: translateX(-50%) !important;
  z-index: 100 !important;
  padding: 9px 12px;
  border: 1px solid rgba(255,255,255,.18);
  border-radius: 16px;
  background: rgba(27,16,5,.84);
  box-shadow: 0 8px 24px rgba(0,0,0,.22);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
}

@media (max-width:560px) {
  .nf-hero-head .nf-hero-top {
    top: 7px !important;
    width: calc(100% - 14px);
    padding: 7px 8px;
    border-radius: 14px;
  }
}


/* MODERN ORDERING HOMEPAGE - PHASE 1 */
.nf { background:#FFFFFF; color:#17120E; }
.nf-wrap { max-width:1180px; }
.nf-modern-nav {
  position:sticky; top:0; z-index:110;
  background:rgba(31,20,12,.97);
  border-bottom:1px solid rgba(255,255,255,.08);
  box-shadow:0 8px 26px rgba(20,12,7,.16);
}
.nf-modern-nav-inner {
  min-height:76px; display:flex; align-items:center;
  justify-content:space-between; gap:24px;
}
.nf-modern-brand {
  display:flex; align-items:center; gap:11px; color:#F6D784;
  font-family:Georgia,"Times New Roman",serif; font-size:28px; white-space:nowrap;
}
.nf-modern-brand-button {
  border:0;
  background:transparent;
  padding:0;
  cursor:pointer;
  text-align:left;
}
.nf-modern-brand-button:hover {
  opacity:.92;
}
.nf-page-heading {
  padding:34px 0 26px;
  background:#FFFFFF;
  border-bottom:1px solid #EEE7DF;
}
.nf-page-title {
  margin:8px 0 0;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:48px;
  line-height:.95;
  letter-spacing:.02em;
  color:#17120E;
}
.nf-page-title span {
  color:#D88D00;
}

.nf-modern-links {
  display:flex; align-items:center; justify-content:flex-end;
  gap:6px; flex-wrap:wrap;
}
.nf-modern-links .btn.ghost {
  color:#FFF8E8 !important; font-size:13px !important;
  padding:9px 12px !important; border-radius:10px;
}
.nf-modern-links .btn.ghost:hover { background:rgba(255,255,255,.08); }
.nf-brand-copy { display:grid; gap:2px; }
.nf-brand-wordmark { color:#F8E1A7; line-height:1; }
.nf-brand-wordmark > span { color:#72B7E4; }
.nf-nav-tagline {
  color:#FFF8E8; font-family:'Montserrat',sans-serif;
  font-size:9px; font-weight:700; letter-spacing:.08em;
  text-transform:uppercase; line-height:1.2;
}
.nf-nav-actions { display:flex; align-items:center; gap:8px; margin-left:auto; }
.nf-menu-button,.nf-cart-button,.nf-admin-gear {
  position:relative; width:42px; height:42px; border-radius:12px;
  border:1px solid rgba(255,255,255,.18); background:rgba(255,255,255,.07);
  color:#FFF8E8; display:grid; place-items:center; cursor:pointer;
}
.nf-menu-button { gap:4px; align-content:center; }
.nf-menu-button span { display:block; width:19px; height:2px; border-radius:2px; background:currentColor; }
.nf-admin-gear { opacity:.62; font-size:17px; }
.nf-cart-badge {
  position:absolute; right:-5px; top:-6px; min-width:20px; height:20px;
  padding:0 5px; border-radius:999px; display:grid; place-items:center;
  background:#F2AA00; color:#17120E; border:2px solid #1F140C;
  font-size:10px; font-weight:900;
}
.nf-modern-links {
  position:absolute; top:calc(100% + 8px); right:20px;
  width:min(290px,calc(100vw - 30px)); display:none;
  padding:10px; border-radius:16px; background:#24170F;
  border:1px solid rgba(255,255,255,.12); box-shadow:0 18px 38px rgba(0,0,0,.28);
}
.nf-modern-links.open { display:grid; gap:3px; }
.nf-modern-links .btn.ghost {
  width:100%; text-align:left; font-size:14px !important;
  padding:12px 13px !important;
}
.nf-modern-trust-icon svg {
  width:20px; height:20px; fill:none; stroke:currentColor;
  stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round;
}
.nf-type-choice { position:relative; }
.nf-type-choice::after {
  content:attr(data-tip); position:absolute; left:8px; right:8px; top:calc(100% + 8px);
  z-index:20; padding:9px 10px; border-radius:10px; background:#24170F; color:#FFF8E8;
  font-size:11px; line-height:1.4; font-weight:650; opacity:0; pointer-events:none;
  transform:translateY(-3px); transition:.15s ease;
}
.nf-type-choice:hover::after,.nf-type-choice:focus-visible::after {
  opacity:1; transform:translateY(0);
}
.nf-bundle-grid.size-only { grid-template-columns:minmax(0,1fr); padding-top:118px; }
.nf-bundle-grid.size-only .nf-size-stack { grid-template-columns:repeat(3,minmax(0,1fr)); }
.nf-nonbundle-note {
  padding:18px; border-radius:16px; background:#F4F8FB; color:#49667B;
  font-size:13px; font-weight:700; line-height:1.55; text-align:center;
}
.nf-cart-tray {
  position:fixed; left:0; right:0; bottom:0; z-index:120;
  background:#24A0ED; border-top:1px solid rgba(255,255,255,.48);
  box-shadow:0 -10px 30px rgba(18,89,132,.28);
}
.nf-cart-tray-inner { width:min(1180px,100%); margin:0 auto; padding:10px 20px 13px; }
.nf-cart-tray-toggle {
  width:100%; border:0; background:transparent; color:#FFF;
  display:flex; justify-content:space-between; align-items:center;
  padding:2px 0 9px; font:inherit; font-size:12px; font-weight:800; cursor:pointer;
}
.nf-cart-tray-label { display:flex; align-items:center; gap:8px; text-transform:uppercase; letter-spacing:.08em; }
.nf-cart-tray-count {
  min-width:21px; height:21px; padding:0 5px; border-radius:999px;
  display:grid; place-items:center; background:#FFF4CE; color:#23465D; font-size:10px;
}
.nf-cart-items {
  max-height:230px; overflow:auto; margin-bottom:10px;
  border-radius:14px; background:rgba(255,255,255,.12);
}
.nf-cart-item {
  display:grid; grid-template-columns:9px minmax(0,1fr) 32px 24px 32px;
  align-items:center; gap:8px; padding:9px 10px; color:#FFF;
  border-bottom:1px solid rgba(255,255,255,.16);
}
.nf-cart-item:last-child { border-bottom:0; }
.nf-cart-item-dot { width:9px; height:9px; border-radius:50%; }
.nf-cart-item-name { display:grid; min-width:0; font-size:12.5px; }
.nf-cart-item-name strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.nf-cart-item-name small { color:rgba(255,255,255,.82); margin-top:2px; }
.nf-cart-item button {
  width:32px; height:32px; border-radius:50%; border:1px solid rgba(255,255,255,.58);
  background:rgba(255,255,255,.12); color:#FFF; font-size:18px; cursor:pointer;
}
.nf-cart-item-qty { text-align:center; font-weight:850; }
.nf-cart-savings { padding:9px 11px; color:#FFF4CE; text-align:right; font-size:12px; font-weight:800; }
.nf-cart-summary { display:flex; align-items:center; gap:16px; }
.nf-cart-totals { flex:1; color:#FFF; font-size:12.5px; line-height:1.4; }
.nf-cart-totals span {
  display:block; margin-top:3px; font-size:10px; text-transform:uppercase; letter-spacing:.1em;
}
.nf-cart-totals strong {
  display:block; font-family:'Bebas Neue',sans-serif; font-size:34px; line-height:1;
}
.nf-cart-summary > .btn { padding:13px 20px; flex-shrink:0; }


/* HOMEPAGE — LIMITED TOP PICK EXCITEMENT */
.nf-top-card-limited,
.nf-top-card-limited:hover,
.nf-top-card-limited.selected {
  position:relative;
  overflow:visible !important;
  padding-top:19px !important;
  border:4px solid #C92228 !important;
  background:
    radial-gradient(
      circle at 50% 14%,
      rgba(255,255,255,.34),
      transparent 36%
    ),
    linear-gradient(
      150deg,
      #B9E0F2 0%,
      #8CC7E5 50%,
      #73B2D7 100%
    ) !important;
  box-shadow:
    0 0 0 3px rgba(201,34,40,.10),
    0 19px 38px rgba(37,113,158,.24),
    0 9px 19px rgba(124,24,28,.14) !important;
  color:#173C52 !important;
}

.nf-top-card-limited:hover {
  transform:translateY(-7px) scale(1.012) !important;
  border-color:#A9151B !important;
  box-shadow:
    0 0 0 4px rgba(201,34,40,.14),
    0 24px 45px rgba(37,113,158,.28),
    0 11px 24px rgba(124,24,28,.18) !important;
}

.nf-top-card-limited.selected {
  box-shadow:
    0 0 0 5px rgba(201,34,40,.17),
    0 22px 42px rgba(37,113,158,.27) !important;
}

.nf-top-card-limited .nf-top-limited-badge,
.nf-top-card-limited:hover .nf-top-limited-badge,
.nf-top-card-limited.selected .nf-top-limited-badge {
  top:-17px;
  min-width:max-content;
  padding:10px 19px;
  border:3px solid #FFFFFF !important;
  border-radius:999px;
  background:
    linear-gradient(
      145deg,
      #D82C32 0%,
      #B4181E 100%
    ) !important;
  color:#FFFFFF !important;
  box-shadow:
    0 7px 16px rgba(111,15,19,.30),
    0 0 0 2px rgba(201,34,40,.10);
  font-size:13px;
  font-weight:950;
  line-height:1;
  letter-spacing:.09em;
  animation:
    nf-limited-badge-arrive .52s
    cubic-bezier(.22,1,.36,1) both;
}

.nf-top-card-limited img {
  border:2px solid rgba(201,34,40,.20);
  border-radius:18px !important;
  background:#FFFFFF;
  box-shadow:
    0 10px 25px rgba(36,91,123,.14),
    inset 0 0 0 1px rgba(255,255,255,.82);
}

.nf-top-card-limited .nf-top-name {
  margin-top:8px;
  color:#173C52 !important;
  font-size:21px;
  font-weight:950;
  line-height:1.1;
}

.nf-top-card-limited .nf-top-tagline {
  margin-top:6px;
  color:#A76700 !important;
  font-size:12.5px;
  font-weight:950;
  letter-spacing:.10em;
}

.nf-top-card-limited .nf-top-limited-copy {
  display:grid;
  gap:8px;
  margin:12px 0 8px;
  padding:12px 12px 11px;
  border:2px solid #D12A30;
  border-radius:15px;
  background:
    linear-gradient(
      145deg,
      #FFFDF7 0%,
      #FFF2F2 100%
    );
  color:#5A3A0B;
  box-shadow:
    0 8px 18px rgba(134,27,31,.12),
    inset 0 0 0 1px rgba(255,255,255,.86);
}

.nf-top-card-limited .nf-top-limited-copy > span {
  color:#5A3A0B;
  font-size:12.5px;
  font-weight:800;
  line-height:1.35;
}

.nf-top-limited-countdown {
  display:grid;
  grid-template-columns:auto auto auto;
  align-items:center;
  justify-content:center;
  gap:7px;
  padding-top:8px;
  border-top:1px solid rgba(201,34,40,.18);
  color:#B0181E;
  text-transform:uppercase;
}

.nf-top-limited-count-label {
  font-size:12px;
  font-weight:950;
  letter-spacing:.09em;
}

.nf-top-limited-count-number {
  color:#C92228 !important;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:48px !important;
  font-weight:400 !important;
  line-height:.75;
  letter-spacing:.01em !important;
  text-shadow:0 2px 0 rgba(255,255,255,.84);
}

.nf-top-limited-count-unit {
  max-width:62px;
  color:#B0181E;
  font-size:11px;
  font-weight:950;
  line-height:1.05;
  letter-spacing:.055em;
  text-align:left;
}

.nf-top-card-limited .nf-top-price {
  margin-top:10px;
  color:#173C52 !important;
  font-size:16.5px;
  font-weight:900;
}

@keyframes nf-limited-badge-arrive {
  0% {
    opacity:0;
    transform:translateX(-50%) translateY(-9px) scale(.82);
  }

  68% {
    opacity:1;
    transform:translateX(-50%) translateY(2px) scale(1.05);
  }

  100% {
    opacity:1;
    transform:translateX(-50%) translateY(0) scale(1);
  }
}

@media (max-width:700px) {
  .nf-top-card-limited,
  .nf-top-card-limited:hover,
  .nf-top-card-limited.selected {
    border-width:3px !important;
    padding-top:17px !important;
  }

  .nf-top-card-limited .nf-top-limited-badge,
  .nf-top-card-limited:hover .nf-top-limited-badge,
  .nf-top-card-limited.selected .nf-top-limited-badge {
    top:-14px;
    padding:8px 14px;
    border-width:2px !important;
    font-size:11px;
  }

  .nf-top-card-limited .nf-top-name {
    font-size:19px;
  }

  .nf-top-card-limited .nf-top-limited-copy {
    padding:10px 9px;
  }

  .nf-top-limited-count-number {
    font-size:42px !important;
  }

  .nf-top-limited-count-unit {
    max-width:56px;
    font-size:9.5px;
  }
}

@media (prefers-reduced-motion:reduce) {
  .nf-top-card-limited .nf-top-limited-badge {
    animation:none !important;
  }
}


/* HOMEPAGE — TOP PICK READABILITY AND COMPACT CARDS */
.nf-top-grid {
  align-items:start;
}

.nf-top-card {
  height:auto;
}

/* Shorter regular cards with the flavor name above the image. */
.nf-top-card:not(.nf-top-card-limited) {
  display:flex;
  flex-direction:column;
  min-height:0;
  padding:18px 16px 20px !important;
}

.nf-top-card:not(.nf-top-card-limited) .nf-top-name-above {
  order:0;
  margin:0 0 14px;
  color:#17120E !important;
  font-size:clamp(24px,1.7vw,30px);
  font-weight:950;
  line-height:1.05;
  letter-spacing:-.015em;
  text-align:center;
}

.nf-top-card:not(.nf-top-card-limited) img,
.nf-top-card:not(.nf-top-card-limited)
.nf-top-image-placeholder {
  order:1;
}

.nf-top-card:not(.nf-top-card-limited) img {
  width:100%;
  max-height:300px;
  aspect-ratio:1.08 / 1;
  object-fit:contain;
}

.nf-top-card:not(.nf-top-card-limited)
.nf-top-image-placeholder {
  min-height:260px;
}

.nf-top-card:not(.nf-top-card-limited)
.nf-top-tagline {
  order:2;
  margin-top:15px;
  color:#976400 !important;
  font-size:16px;
  font-weight:950;
  line-height:1.25;
  letter-spacing:.075em;
  text-align:center;
}

.nf-top-card:not(.nf-top-card-limited)
.nf-top-price {
  order:3;
  margin-top:9px;
  color:#17120E !important;
  font-size:18px;
  font-weight:900;
  line-height:1.25;
  text-align:center;
}

/* Increase all important Limited Flavor text to readable sizes. */
.nf-top-card-limited .nf-top-name {
  font-size:26px !important;
  line-height:1.08;
}

.nf-top-card-limited .nf-top-tagline {
  font-size:16px !important;
  line-height:1.25;
}

.nf-top-limited-message,
.nf-top-card-limited
.nf-top-limited-copy
.nf-top-limited-message {
  display:grid;
  gap:3px;
  color:#55360A !important;
  font-size:16px !important;
  font-weight:800 !important;
  line-height:1.35;
  text-align:center;
}

.nf-top-limited-message b {
  color:#55360A;
  font-size:17px;
  font-weight:950;
  line-height:1.25;
}

.nf-top-limited-message > span {
  display:block;
  color:#55360A;
  font-size:16px;
  font-weight:800;
  line-height:1.35;
}

.nf-top-limited-count-label {
  font-size:16px !important;
}

.nf-top-limited-count-number {
  font-size:56px !important;
}

.nf-top-limited-count-unit {
  max-width:82px;
  font-size:16px !important;
  line-height:1.05;
}

.nf-top-card-limited .nf-top-price {
  font-size:18px !important;
  line-height:1.25;
}

@media (max-width:900px) {
  .nf-top-card:not(.nf-top-card-limited)
  .nf-top-name-above {
    font-size:23px;
  }

  .nf-top-card:not(.nf-top-card-limited) img {
    max-height:270px;
  }
}

@media (max-width:640px) {
  .nf-top-card:not(.nf-top-card-limited) {
    padding:16px 12px 18px !important;
  }

  .nf-top-card:not(.nf-top-card-limited)
  .nf-top-name-above {
    margin-bottom:11px;
    font-size:21px;
  }

  .nf-top-card:not(.nf-top-card-limited) img {
    max-height:230px;
  }

  .nf-top-card:not(.nf-top-card-limited)
  .nf-top-tagline {
    margin-top:12px;
    font-size:16px;
  }

  .nf-top-card:not(.nf-top-card-limited)
  .nf-top-price {
    font-size:17px;
  }

  .nf-top-card-limited .nf-top-name {
    font-size:22px !important;
  }

  .nf-top-limited-message,
  .nf-top-limited-message > span {
    font-size:16px !important;
  }

  .nf-top-limited-count-number {
    font-size:50px !important;
  }

  .nf-top-limited-count-label,
  .nf-top-limited-count-unit {
    font-size:16px !important;
  }
}


/* HOMEPAGE — CENTERED TOP PICKS WITH HONEYCOMB TEXTURE */

/*
  The Limited Flavor establishes the height of the Top Picks row.
  The three regular cards remain compact and center themselves
  vertically instead of stretching and leaving empty space inside.
*/
.nf-top-grid {
  align-items:stretch !important;
}

.nf-top-card-limited {
  align-self:stretch !important;
}

.nf-top-card:not(.nf-top-card-limited) {
  position:relative;
  isolation:isolate;
  align-self:center !important;
  height:auto !important;
  min-height:0 !important;
  max-height:none !important;
  overflow:hidden;
}

/*
  A very subtle CSS-only honeycomb pattern gives the compact cards
  an intentional textured finish without adding words or imagery.
*/
.nf-top-card:not(.nf-top-card-limited)::before {
  content:"";
  position:absolute;
  inset:0;
  z-index:0;
  pointer-events:none;
  border-radius:inherit;
  opacity:.18;
  background-image:
    linear-gradient(
      30deg,
      rgba(255,255,255,.34) 12%,
      transparent 12.5%,
      transparent 87%,
      rgba(255,255,255,.34) 87.5%,
      rgba(255,255,255,.34)
    ),
    linear-gradient(
      150deg,
      rgba(255,255,255,.34) 12%,
      transparent 12.5%,
      transparent 87%,
      rgba(255,255,255,.34) 87.5%,
      rgba(255,255,255,.34)
    ),
    linear-gradient(
      30deg,
      rgba(255,255,255,.34) 12%,
      transparent 12.5%,
      transparent 87%,
      rgba(255,255,255,.34) 87.5%,
      rgba(255,255,255,.34)
    ),
    linear-gradient(
      150deg,
      rgba(255,255,255,.34) 12%,
      transparent 12.5%,
      transparent 87%,
      rgba(255,255,255,.34) 87.5%,
      rgba(255,255,255,.34)
    ),
    linear-gradient(
      60deg,
      rgba(133,84,0,.09) 25%,
      transparent 25.5%,
      transparent 75%,
      rgba(133,84,0,.09) 75%,
      rgba(133,84,0,.09)
    );
  background-size:28px 49px;
  background-position:
    0 0,
    0 0,
    14px 24.5px,
    14px 24.5px,
    0 0;
}

.nf-top-card:not(.nf-top-card-limited) > * {
  position:relative;
  z-index:1;
}

.nf-top-card:not(.nf-top-card-limited):hover::before,
.nf-top-card:not(.nf-top-card-limited).selected::before {
  opacity:.13;
}

/*
  Preserve a little editorial breathing room while ensuring the
  compact cards never appear attached to the top or bottom edge.
*/
@media (min-width:901px) {
  .nf-top-card:not(.nf-top-card-limited) {
    margin-top:clamp(20px,2.3vw,38px);
    margin-bottom:clamp(20px,2.3vw,38px);
  }
}

@media (max-width:900px) {
  .nf-top-card:not(.nf-top-card-limited) {
    margin-top:18px;
    margin-bottom:18px;
  }

  .nf-top-card:not(.nf-top-card-limited)::before {
    background-size:24px 42px;
    background-position:
      0 0,
      0 0,
      12px 21px,
      12px 21px,
      0 0;
  }
}

@media (max-width:640px) {
  .nf-top-grid {
    align-items:start !important;
  }

  .nf-top-card-limited,
  .nf-top-card:not(.nf-top-card-limited) {
    align-self:start !important;
    margin-top:0;
    margin-bottom:0;
  }

  .nf-top-card:not(.nf-top-card-limited)::before {
    opacity:.13;
  }
}


/* HOMEPAGE — SAFE TOP PICK NAVIGATION AND SOLD OUT OVERLAY */
.nf-top-card {
  cursor:pointer;
}

.nf-top-image-shell {
  position:relative;
  width:100%;
  min-width:0;
  overflow:hidden;
  border-radius:16px;
}

.nf-top-card:not(.nf-top-card-limited)
.nf-top-image-shell {
  order:1;
}

.nf-top-image-shell > img {
  display:block;
}

.nf-top-sold-out-overlay {
  position:absolute;
  inset:0;
  z-index:5;
  display:grid;
  place-items:center;
  padding:18px;
  border-radius:inherit;
  background:
    linear-gradient(
      145deg,
      rgba(20,49,67,.88),
      rgba(10,31,44,.94)
    );
  color:#FFFFFF;
  text-align:center;
  pointer-events:none;
}

.nf-top-sold-out-overlay strong {
  padding:10px 18px;
  border:2px solid rgba(255,255,255,.88);
  border-radius:999px;
  background:rgba(183,34,34,.94);
  box-shadow:
    0 8px 20px rgba(0,0,0,.24),
    0 0 0 4px rgba(255,255,255,.10);
  color:#FFFFFF;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:30px;
  font-weight:400;
  line-height:1;
  letter-spacing:.09em;
  text-transform:uppercase;
}

.nf-top-card-sold-out .nf-top-price {
  color:#8E2525 !important;
  font-weight:950 !important;
}

.nf-top-card:focus-visible {
  outline:4px solid rgba(20,127,190,.34);
  outline-offset:4px;
}

.nf-admin-sold-out-toggle {
  margin-top:4px;
  border:1px solid #E7B6B6;
  border-radius:12px;
  background:#FFF4F4;
  color:#8E2525;
}

.nf-admin-sold-out-toggle span {
  color:#8E2525;
  font-weight:900;
}

.nf-admin-sold-out-help {
  display:block;
  margin:-4px 0 8px;
  color:#7A5B5B;
  font-size:12px;
  font-weight:650;
  line-height:1.45;
}

@media (max-width:640px) {
  .nf-top-sold-out-overlay strong {
    padding:9px 14px;
    font-size:25px;
  }
}


/* HOMEPAGE — MOBILE TOP PICKS CENTERED BESIDE LIMITED FLAVOR */

/*
  The Limited Flavor creates a taller first grid row on mobile.
  Center the regular card vertically inside that row so the open
  space is divided evenly above and below instead of collecting
  underneath the card.
*/
@media (max-width:640px) {
  .nf-top-grid {
    align-items:stretch !important;
  }

  .nf-top-grid > .nf-top-card-limited {
    align-self:stretch !important;
  }

  .nf-top-grid >
  .nf-top-card:not(.nf-top-card-limited) {
    align-self:center !important;
    margin-top:0 !important;
    margin-bottom:0 !important;
  }
}


/* HOMEPAGE — TOP PICKS USE LIVE INVENTORY */
.nf-top-card-size-sold-out:not(:disabled) {
  cursor:pointer;
}

.nf-top-card-all-sold-out,
.nf-top-card-all-sold-out:hover {
  cursor:not-allowed !important;
  opacity:.82;
  transform:none !important;
}

.nf-top-sold-out-overlay {
  align-content:center;
  gap:10px;
}

.nf-top-sold-out-overlay > span {
  max-width:180px;
  padding:6px 10px;
  border-radius:999px;
  background:rgba(255,255,255,.94);
  color:#173C52;
  font-size:14px;
  font-weight:950;
  line-height:1.25;
  text-align:center;
}

.nf-top-limited-size-label {
  margin-top:7px;
  color:#8E2525;
  font-size:14px;
  font-weight:950;
  line-height:1.2;
  letter-spacing:.08em;
  text-align:center;
  text-transform:uppercase;
}

.nf-top-limited-untracked {
  margin-top:7px;
  padding:11px 12px;
  border-top:1px solid rgba(201,34,40,.18);
  color:#B0181E;
  font-size:17px;
  font-weight:950;
  line-height:1.3;
  text-align:center;
}

.nf-pick-card {
  scroll-margin-top:110px;
}

.nf-pick-card.nf-top-pick-target {
  position:relative;
  z-index:2;
  outline:5px solid rgba(20,127,190,.30);
  outline-offset:4px;
  box-shadow:
    0 0 0 8px rgba(247,196,28,.18),
    0 22px 42px rgba(36,112,155,.22);
  animation:
    nf-top-pick-target-pulse .72s
    cubic-bezier(.22,1,.36,1) both;
}

@keyframes nf-top-pick-target-pulse {
  0% {
    transform:scale(.96);
  }

  65% {
    transform:scale(1.025);
  }

  100% {
    transform:scale(1);
  }
}

.nf-admin-limited-stock-intro {
  min-height:100%;
  display:grid;
  align-content:center;
  gap:5px;
  padding:12px;
  border:1px solid #B7D9EC;
  border-radius:12px;
  background:#F1FAFF;
}

.nf-admin-limited-stock-intro strong {
  color:#176D9F;
  font-size:13px;
  font-weight:950;
}

.nf-admin-limited-stock-intro span {
  color:#456879;
  font-size:12px;
  font-weight:700;
  line-height:1.4;
}

.nf-admin-limited-live-stock {
  display:grid;
  gap:13px;
  margin-top:13px;
  padding:15px;
  border:2px solid #8DC6E3;
  border-radius:15px;
  background:
    linear-gradient(
      145deg,
      #F5FCFF,
      #EAF7FD
    );
}

.nf-admin-limited-live-stock-heading {
  display:grid;
  gap:3px;
}

.nf-admin-limited-live-stock-heading strong {
  color:#174F72;
  font-size:16px;
  font-weight:950;
}

.nf-admin-limited-live-stock-heading span {
  color:#557584;
  font-size:12px;
  font-weight:700;
  line-height:1.4;
}

.nf-admin-limited-stock-type {
  display:grid;
  gap:7px;
}

.nf-admin-limited-stock-type-label {
  color:#8B5E00;
  font-size:12px;
  font-weight:950;
  letter-spacing:.07em;
  text-transform:uppercase;
}

.nf-admin-limited-stock-grid {
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:8px;
}

.nf-admin-limited-stock-grid label {
  display:grid;
  gap:5px;
  padding:9px;
  border:1px solid #D3E4ED;
  border-radius:11px;
  background:#FFFFFF;
}

.nf-admin-limited-stock-grid label > span {
  color:#3F5F70;
  font-size:12px;
  font-weight:900;
  text-align:center;
}

.nf-admin-limited-stock-grid input {
  width:100%;
  min-width:0;
  padding:9px 6px;
  font-size:16px;
  font-weight:900;
  text-align:center;
}

.nf-admin-limited-live-stock > small {
  color:#557584;
  font-size:11.5px;
  font-weight:700;
  line-height:1.45;
}

@media (max-width:640px) {
  .nf-top-sold-out-overlay > span {
    max-width:145px;
    font-size:12px;
  }

  .nf-top-limited-size-label {
    font-size:12px;
  }

  .nf-admin-limited-stock-grid {
    grid-template-columns:repeat(3,minmax(0,1fr));
    gap:5px;
  }

  .nf-admin-limited-stock-grid label {
    padding:7px 5px;
  }

  .nf-admin-limited-stock-grid input {
    font-size:15px;
  }
}

@media (prefers-reduced-motion:reduce) {
  .nf-pick-card.nf-top-pick-target {
    animation:none !important;
  }
}


/* HOMEPAGE — TOP PICKS ADD DIRECTLY WITH LIVE INVENTORY */
.nf-continue-help > div > strong:only-child {
  display:block;
  max-width:310px;
  font-size:16px;
  line-height:1.4;
}

/* HOMEPAGE — LINE JARS INSIDE BLUE CART BAR */
.nf-cart-tray .nf-cart-summary {
  display:grid;
  grid-template-columns:
    minmax(410px,1.45fr)
    minmax(145px,.48fr)
    auto;
  align-items:center;
  gap:16px;
}

.nf-cart-bundle-rail {
  min-width:0;
  display:grid;
  grid-template-columns:minmax(180px,.65fr) minmax(0,1.35fr);
  align-items:center;
  gap:14px;
  padding-right:17px;
  border-right:1px solid rgba(255,255,255,.33);
  color:#FFFFFF;
}

.nf-cart-bundle-rail-copy {
  min-width:0;
  display:grid;
  gap:4px;
}

.nf-cart-bundle-rail-heading {
  color:#FFF1AE;
  font-size:10px;
  font-weight:950;
  line-height:1.2;
  letter-spacing:.09em;
  text-transform:uppercase;
}

.nf-cart-bundle-rail-status {
  min-width:0;
  display:grid;
  gap:2px;
}

.nf-cart-bundle-rail-status strong {
  overflow:hidden;
  color:#FFFFFF;
  font-size:13px;
  font-weight:950;
  line-height:1.2;
  text-overflow:ellipsis;
  white-space:nowrap;
}

.nf-cart-bundle-rail-status span {
  overflow:hidden;
  color:rgba(255,255,255,.83);
  font-size:9.5px;
  font-weight:700;
  line-height:1.3;
  text-overflow:ellipsis;
  white-space:nowrap;
}

.nf-cart-bundle-rail-jars {
  min-width:0;
  display:flex;
  align-items:flex-end;
  gap:6px;
  overflow-x:auto;
  padding:2px 3px 3px;
  scrollbar-width:thin;
  scrollbar-color:
    rgba(255,255,255,.48)
    rgba(255,255,255,.10);
}

.nf-cart-bundle-rail-jar {
  flex:0 0 54px;
  display:grid;
  justify-items:center;
  align-items:end;
  gap:0;
}

.nf-cart-bundle-rail-jar svg {
  overflow:visible;
  filter:drop-shadow(0 5px 6px rgba(11,74,111,.24));
}

.nf-cart-bundle-rail-jar > span {
  max-width:54px;
  overflow:hidden;
  color:#FFFFFF;
  font-size:7px;
  font-weight:900;
  line-height:1.1;
  letter-spacing:.04em;
  text-align:center;
  text-overflow:ellipsis;
  text-transform:uppercase;
  white-space:nowrap;
}

.nf-cart-bundle-rail-jar.is-complete {
  animation:
    nf-cart-bundle-jar-enter .38s
    cubic-bezier(.22,1,.36,1) both;
}

.nf-cart-bundle-rail-jar.is-current > div {
  gap:0 !important;
}

.nf-cart-bundle-rail-jar.is-current > div > div:last-child {
  margin-top:-3px;
  font-size:8px !important;
}

.nf-cart-totals {
  min-width:0;
}

@keyframes nf-cart-bundle-jar-enter {
  0% {
    opacity:0;
    transform:translateY(8px) scale(.72);
  }

  70% {
    opacity:1;
    transform:translateY(-2px) scale(1.05);
  }

  100% {
    opacity:1;
    transform:translateY(0) scale(1);
  }
}

@media (max-width:900px) {
  .nf-cart-tray .nf-cart-summary {
    grid-template-columns:
      minmax(315px,1.25fr)
      minmax(125px,.45fr)
      auto;
    gap:11px;
  }

  .nf-cart-bundle-rail {
    grid-template-columns:minmax(145px,.62fr) minmax(0,1.38fr);
    gap:9px;
    padding-right:11px;
  }

  .nf-cart-bundle-rail-heading {
    font-size:8.5px;
  }

  .nf-cart-bundle-rail-status strong {
    font-size:11px;
  }

  .nf-cart-bundle-rail-status span {
    font-size:8px;
  }

  .nf-cart-bundle-rail-jar {
    flex-basis:47px;
  }

  .nf-cart-bundle-rail-jar svg {
    width:46px;
    height:46px;
  }
}

@media (max-width:640px) {
  .nf-cart-tray .nf-cart-summary {
    grid-template-columns:minmax(0,1fr) auto;
    gap:8px 10px;
  }

  .nf-cart-bundle-rail {
    grid-column:1 / -1;
    width:100%;
    grid-template-columns:minmax(130px,.72fr) minmax(0,1.28fr);
    gap:8px;
    padding:3px 0 7px;
    border-right:0;
    border-bottom:1px solid rgba(255,255,255,.28);
  }

  .nf-cart-bundle-rail-heading {
    font-size:8px;
  }

  .nf-cart-bundle-rail-status strong {
    font-size:10.5px;
  }

  .nf-cart-bundle-rail-status span {
    font-size:7.5px;
  }

  .nf-cart-bundle-rail-jars {
    gap:2px;
  }

  .nf-cart-bundle-rail-jar {
    flex-basis:41px;
  }

  .nf-cart-bundle-rail-jar svg {
    width:40px;
    height:40px;
  }

  .nf-cart-bundle-rail-jar > span {
    max-width:41px;
    font-size:6px;
  }

  .nf-cart-summary > .btn {
    align-self:end;
  }
}

@media (prefers-reduced-motion:reduce) {
  .nf-cart-bundle-rail-jar.is-complete {
    animation:none !important;
  }
}

.nf-about {
  padding-top:44px; padding-bottom:60px;
  display:grid; grid-template-columns:minmax(280px,.8fr) minmax(0,1.2fr);
  align-items:center; gap:42px;
}
.nf-about-image {
  min-height:410px; display:grid; place-items:center; align-content:center; gap:18px;
  border-radius:24px; background:linear-gradient(145deg,#FFF8E8,#F2ECE4);
  border:1px solid #E8DFD4; color:#8A796C; font-size:12px; font-weight:700;
}
.nf-about-copy h2 {
  margin:10px 0 18px; font-family:'Bebas Neue',Impact,sans-serif;
  font-size:48px; line-height:.95;
}
.nf-about-copy p { color:#5D5148; font-size:15px; line-height:1.75; }

.nf-modern-hero { background:#FFFFFF; padding:54px 0 34px; }
.nf-modern-hero-grid {
  display:grid; grid-template-columns:minmax(0,.9fr) minmax(420px,1.1fr);
  align-items:center; gap:36px;
}
.nf-modern-kicker {
  color:#C98500; font-size:12px; font-weight:800;
  letter-spacing:.16em; text-transform:uppercase;
}
.nf-modern-title {
  margin:12px 0 0; font-family:'Bebas Neue',Impact,sans-serif;
  font-size:74px; line-height:.9; letter-spacing:.01em; color:#17120E;
}
.nf-modern-title span { color:#D88D00; }
.nf-modern-subtitle {
  margin:18px 0 0; max-width:520px; font-size:18px;
  line-height:1.55; color:#51463D;
}
.nf-modern-primary {
  margin-top:24px; border:none; border-radius:14px;
  background:linear-gradient(135deg,#FFD447,#F2AA00);
  color:#17120E; font-weight:800; font-size:15px;
  padding:15px 24px; box-shadow:0 10px 24px rgba(226,153,0,.24);
  cursor:pointer;
}
.nf-modern-trust {
  display:grid; grid-template-columns:repeat(3,minmax(0,1fr));
  gap:14px; margin-top:28px; max-width:580px;
}
.nf-modern-trust-item {
  display:flex; align-items:flex-start; gap:9px; padding-right:12px;
  border-right:1px solid #E9E3DC;
}
.nf-modern-trust-item:last-child { border-right:none; }
.nf-modern-trust-icon {
  width:30px; height:30px; border-radius:50%; display:grid;
  place-items:center; background:#FFF4CE; color:#B97300;
  flex:0 0 30px; font-weight:800;
}
.nf-modern-trust-title {
  font-size:11px; font-weight:800; text-transform:uppercase; line-height:1.25;
}
.nf-modern-trust-copy { margin-top:2px; font-size:11px; color:#6F6258; }
.nf-modern-hero-image {
  width:100%; max-height:540px; object-fit:contain;
  filter:drop-shadow(0 24px 28px rgba(88,49,14,.16));
}
.nf-showcase { padding:18px 0 42px; }
.nf-promo-grid { display:grid; grid-template-columns:1fr 1fr; gap:18px; }
.nf-promo-card {
  min-height:240px;
  display:grid;
  grid-template-columns:47% 53%;
  align-items:stretch;
  overflow:hidden;
  border:1px solid #E7E1DA;
  border-radius:24px;
  background:#FFFFFF;
  box-shadow:0 18px 42px rgba(49,35,24,.14);
}
.nf-promo-card img {
  width:100%;
  height:100%;
  min-height:240px;
  object-fit:contain;
  object-position:center bottom;
  align-self:stretch;
  padding:14px 10px 8px;
  background:
    radial-gradient(circle at 50% 54%,rgba(247,196,28,.18),transparent 44%),
    linear-gradient(145deg,#FBF7F1,#F2ECE4);
  border-right:1px solid #EAE2D8;
  filter:none;
}
.nf-promo-copy {
  display:flex;
  flex-direction:column;
  justify-content:center;
  padding:30px 28px;
}
.nf-promo-title {
  font-family:'Bebas Neue',Impact,sans-serif; font-size:35px;
  line-height:.96; margin:0;
}
.nf-promo-text {
  margin:10px 0 0; color:#5D5148; font-size:14px; line-height:1.5;
}
.nf-promo-action {
  margin-top:17px;
  border:1px solid #4F91C6;
  border-radius:12px;
  background:linear-gradient(145deg,#6FA9D3,#4F91C6);
  color:#FFFFFF;
  padding:11px 16px;
  font-weight:800;
  cursor:pointer;
  box-shadow:0 9px 20px rgba(79,145,198,.24);
}
.nf-promo-action:hover {
  background:linear-gradient(145deg,#7BB4DC,#5598CD);
  border-color:#4584B7;
  transform:translateY(-1px);
}
.nf-section-row {
  display:flex; justify-content:space-between; align-items:end;
  gap:16px; margin:34px 0 14px;
}
.nf-section-title {
  margin:0; font-family:'Bebas Neue',Impact,sans-serif;
  font-size:38px; letter-spacing:.02em;
}
.nf-section-note { color:#8C7C70; font-size:13px; }
.nf-top-grid {
  display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:16px;
}
.nf-top-card,.nf-flavor-preview {
  border:1px solid #ECE6DF; background:#FFF; border-radius:18px;
  box-shadow:0 8px 22px rgba(46,33,23,.08); overflow:hidden;
}
.nf-top-card {
  position:relative; padding:14px 14px 16px; cursor:pointer; text-align:left;
}
.nf-top-card:hover,.nf-flavor-preview:hover {
  transform:translateY(-2px);
  box-shadow:0 12px 28px rgba(46,33,23,.12);
}
.nf-top-badge {
  position:absolute; top:12px; left:12px; z-index:2;
  border-radius:999px; background:#FFD24A; padding:5px 8px;
  font-size:9px; font-weight:800; text-transform:uppercase; letter-spacing:.06em;
}
.nf-top-card img {
  width:100%; aspect-ratio:1/1; object-fit:contain;
  filter:drop-shadow(0 13px 13px rgba(59,37,17,.16));
}
.nf-top-name { font-size:16px; font-weight:800; }
.nf-top-price { margin-top:4px; color:#6F6258; font-size:13px; }
.nf-top-add {
  position:absolute; right:13px; bottom:13px; width:34px; height:34px;
  border-radius:50%; border:none; background:#F2AA00; color:#FFF;
  font-size:24px; line-height:1; cursor:pointer;
}
.nf-all-flavors {
  display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:14px;
}
.nf-flavor-preview { padding:12px; cursor:pointer; text-align:center; }
.nf-flavor-preview-art {
  height:116px; display:grid; place-items:center; border-radius:14px;
  background:linear-gradient(145deg,#FFF9E9,#FFF);
}
.nf-flavor-preview-dot {
  width:72px; height:72px; border-radius:50%; display:grid; place-items:center;
  color:#FFF; font-family:'Bebas Neue',Impact,sans-serif; font-size:17px;
  letter-spacing:.03em; box-shadow:0 10px 18px rgba(0,0,0,.12);
  border:5px solid #1E140D; padding:5px;
}
.nf-flavor-preview-name { margin-top:10px; font-size:13px; font-weight:750; }
.nf-pick-grid {
  display:grid;
  grid-template-columns:repeat(5,minmax(0,1fr));
  gap:14px;
}
.nf-pick-card {
  position:relative;
  min-width:0;
  border:1px solid #ECE6DF;
  background:#FFF;
  border-radius:18px;
  box-shadow:0 8px 22px rgba(46,33,23,.08);
  overflow:hidden;
  transition:transform .15s ease,box-shadow .15s ease,border-color .15s ease;
}
.nf-pick-card:hover {
  transform:translateY(-2px);
  box-shadow:0 12px 28px rgba(46,33,23,.12);
}
.nf-pick-card.selected {
  border-color:#E2A000;
  box-shadow:0 0 0 3px rgba(247,196,28,.22),0 12px 28px rgba(46,33,23,.11);
}
.nf-pick-image-wrap {
  position:relative;
  height:164px;
  display:grid;
  place-items:center;
  background:linear-gradient(145deg,#FFF,#FFF9EC);
  overflow:hidden;
}
.nf-pick-image {
  width:100%;
  height:100%;
  object-fit:contain;
  padding:8px;
  filter:drop-shadow(0 12px 12px rgba(33,22,12,.14));
}
.nf-pick-placeholder {
  width:92px;
  height:92px;
  border-radius:50%;
  display:grid;
  place-items:center;
  border:7px solid #1D140D;
  color:#FFF;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:20px;
  text-align:center;
  padding:9px;
}
.nf-pick-body {
  display:flex;
  flex-direction:column;
  min-height:142px;
  padding:15px 14px 14px;
}
.nf-pick-name {
  min-height:38px;
  font-size:13px;
  line-height:1.35;
  font-weight:800;
}
.nf-pick-controls {
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:7px;
  margin-top:auto;
}
.nf-pick-add,.nf-pick-qty-btn {
  border:none;
  background:#F2AA00;
  color:#17120E;
  font-weight:900;
  cursor:pointer;
  box-shadow:0 5px 12px rgba(226,153,0,.2);
}
.nf-pick-add {
  width:100%;
  margin-top:auto;
  padding:11px 9px;
  border-radius:11px;
}
.nf-pick-qty-btn {
  width:32px;
  height:32px;
  border-radius:50%;
  font-size:18px;
}
.nf-pick-qty {
  flex:1;
  text-align:center;
  font-weight:850;
}
.nf-pick-stock {
  min-height:22px;
  margin-top:8px;
  margin-bottom:12px;
  font-size:12.5px;
  line-height:1.45;
  font-weight:600;
  color:#74685F;
}
.nf-pick-overlay {
  position:absolute;
  inset:0;
  display:grid;
  place-items:center;
  padding:12px;
  background:rgba(24,16,10,.82);
  color:#FFF;
  font-size:11px;
  font-weight:850;
  letter-spacing:.12em;
  text-transform:uppercase;
  text-align:center;
  z-index:3;
}
.nf-admin-flavor-image {
  width:74px;
  height:74px;
  border-radius:14px;
  object-fit:contain;
  background:#FFF;
  border:1px solid #E5DACB;
  box-shadow:0 5px 12px rgba(50,34,20,.07);
}
@media (max-width:900px) {
  .nf-pick-grid { grid-template-columns:repeat(3,minmax(0,1fr)); }
}
@media (max-width:640px) {
  .nf-pick-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .nf-pick-image-wrap { height:145px; }
}

.nf-order-shell { margin-top:0 !important; padding-top:14px !important; }
.nf-order-panel {
  border-radius:24px; border:1px solid #ECE6DF; background:#FFFFFF;
  box-shadow:0 12px 34px rgba(46,33,23,.09);
}
.nf-club-card { display:none !important; }
.nf-bundle-builder {
  position:relative;
  margin-top:26px;
  padding:26px;
  overflow:hidden;
  border:1px solid #E9E2D9;
  border-radius:24px;
  background:#FFF;
  box-shadow:0 12px 30px rgba(45,31,20,.08);
}
.nf-bundle-headline {
  position:absolute;
  top:20px;
  left:24px;
  right:24px;
  z-index:0;
  display:flex;
  flex-wrap:wrap;
  align-items:baseline;
  gap:12px;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:clamp(52px,7vw,102px);
  line-height:.84;
  letter-spacing:.01em;
  pointer-events:none;
}
.nf-bundle-headline-main { color:#082C5C; }
.nf-bundle-headline-price { color:#5A9BCB; }
.nf-bundle-grid {
  position:relative;
  z-index:2;
  display:grid;
  grid-template-columns:minmax(220px,.72fr) minmax(320px,1.28fr);
  align-items:start;
  gap:22px;
  padding-top:0;
}
.nf-size-stack {
  display:grid;
  gap:10px;
  align-self:center;
}
.nf-size-stack .btn {
  min-height:72px;
  padding:13px 18px;
  text-align:left;
  border-radius:16px;
  background:#FFF;
  box-shadow:0 8px 20px rgba(45,31,20,.08);
}
.nf-size-stack .btn.on {
  background:linear-gradient(145deg,#FFD75A,#F2AA00);
}
.nf-bundle-visual {
  position:relative;
  min-height:350px;
  display:grid;
  grid-template-columns:minmax(200px,1fr) minmax(150px,.55fr);
  align-items:end;
  gap:8px;
}
.nf-bundle-copy {
  align-self:center;
  padding:16px 0 24px;
  color:#082C5C;
}
.nf-bundle-copy strong {
  display:block;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:34px;
  line-height:.96;
  letter-spacing:.02em;
}
.nf-bundle-copy p {
  margin:12px 0 0;
  font-size:15px;
  line-height:1.55;
  font-weight:700;
}
.nf-bundle-progress {
  margin-top:15px;
  font-size:13px;
  line-height:1.45;
  color:#5C7088;
}
.nf-bundle-progress b { color:#082C5C; }
@media (max-width:780px) {
  .nf-bundle-builder { padding:20px 16px; }
  .nf-bundle-headline {
    position:relative;
    top:auto;
    left:auto;
    right:auto;
    font-size:56px;
    margin-bottom:18px;
  }
  .nf-bundle-grid {
    grid-template-columns:1fr;
    padding-top:0;
    gap:18px;
  }
  .nf-size-stack {
    grid-template-columns:repeat(3,minmax(0,1fr));
  }
  .nf-size-stack .btn {
    min-height:66px;
    padding:11px 10px;
  }
  .nf-bundle-visual {
    min-height:300px;
    grid-template-columns:minmax(180px,1fr) minmax(130px,.6fr);
  }
}
@media (max-width:520px) {
  .nf-bundle-headline { font-size:45px; }
  .nf-size-stack { grid-template-columns:1fr; }
  .nf-bundle-visual {
    min-height:430px;
    grid-template-columns:1fr;
  }
  .nf-bundle-copy {
    text-align:center;
    padding-top:0;
  }
}


/* Desktop bundle purchase flow */
@media (min-width:781px) {
  .nf-bundle-grid {
    display:grid;
    grid-template-columns:1fr !important;
    align-items:stretch;
    gap:16px;
    padding-top:0 !important;
  }

  .nf-bundle-visual {
    grid-row:1;
    width:100%;
    min-height:0 !important;
  }

  .nf-size-stack {
    grid-row:2;
    display:grid;
    grid-template-columns:repeat(3,minmax(0,1fr)) !important;
    gap:12px;
    width:100%;
  }

  .nf-size-stack .btn {
    min-height:88px;
  }

  .nf-bundle-grid.size-only {
    padding-top:0 !important;
  }

  .nf-bundle-grid.size-only .nf-size-stack {
    grid-template-columns:repeat(3,minmax(0,1fr)) !important;
  }

  .nf-bundle-grid.size-only .nf-nonbundle-note {
    grid-row:1;
  }
}

@media (max-width:900px) {
  .nf-modern-hero-grid { grid-template-columns:1fr; }
  .nf-modern-hero-image { max-height:420px; }
  .nf-top-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .nf-all-flavors { grid-template-columns:repeat(3,minmax(0,1fr)); }
}
@media (max-width:640px) {
  .nf-cart-tray {
    contain:layout paint;
  }
  .nf-cart-tray:not(.open) .nf-cart-tray-inner {
    min-height:64px;
  }
}

@media (max-width:640px) {
  .nf-modern-nav-inner { min-height:66px; gap:10px; }
  .nf-modern-brand { font-size:19px; gap:8px; }
  .nf-nav-tagline { font-size:7px; letter-spacing:.045em; }
  .nf-menu-button,.nf-cart-button,.nf-admin-gear { width:38px; height:38px; border-radius:11px; }
  .nf-nav-actions { gap:5px; }
  .nf-modern-links { right:8px; width:calc(100vw - 16px); }

  .nf-modern-brand { font-size:21px; }
  .nf-page-heading { padding:25px 0 20px; }
  .nf-page-title { font-size:38px; }

  .nf-modern-brand img { width:43px !important; height:43px !important; }
  .nf-modern-links { max-width:58%; gap:0; }
  .nf-modern-links .btn.ghost { font-size:10px !important; padding:6px 7px !important; }
  .nf-modern-hero { padding:34px 0 22px; }
  .nf-modern-hero-grid { gap:18px; }
  .nf-modern-title { font-size:50px; }
  .nf-modern-subtitle { font-size:15px; }
  .nf-modern-trust { gap:8px; }
  .nf-modern-trust-item {
    display:flex; align-items:center; gap:7px; border-right:none; padding-right:0;
  }
  .nf-modern-trust-icon { width:28px; height:28px; flex-basis:28px; }
  .nf-modern-trust-icon svg { width:18px; height:18px; }
  .nf-modern-trust-copy { display:none; }
  .nf-modern-trust-title { font-size:9px; }
  .nf-bundle-grid.size-only { padding-top:0; }
  .nf-bundle-grid.size-only .nf-size-stack { grid-template-columns:1fr; }
  .nf-cart-tray-inner { padding:9px 12px 11px; }
  .nf-cart-summary { gap:10px; }
  .nf-cart-summary > .btn { padding:12px 13px; font-size:12.5px; max-width:47%; }
  .nf-cart-totals strong { font-size:30px; }
  .nf-about { grid-template-columns:1fr; padding-top:26px; gap:24px; }
  .nf-about-image { min-height:280px; }
  .nf-about-copy h2 { font-size:39px; }

  .nf-modern-hero-image { max-height:310px; }
  .nf-promo-grid { grid-template-columns:1fr; }
  .nf-promo-card {
    min-height:210px;
    grid-template-columns:45% 55%;
  }
  .nf-promo-card img {
    min-height:210px;
    height:100%;
    padding:10px 6px 6px;
  }
  .nf-promo-copy {
    padding:22px 18px;
  }
  .nf-promo-title { font-size:29px; }
  .nf-top-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .nf-all-flavors { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .nf-section-title { font-size:32px; }
}


/* STOREFRONT PHASE 1 REFINEMENT */
.nf-modern-nav-inner { position:relative; }
.nf-modern-links {
  top:calc(100% + 12px);
  right:74px;
  width:min(340px,calc(100vw - 30px));
  padding:12px;
  border-radius:20px;
  background:linear-gradient(155deg,#2B1B12 0%,#1E130D 100%);
  border:1px solid rgba(247,196,28,.24);
  box-shadow:0 22px 54px rgba(0,0,0,.34);
}
.nf-modern-links.open { gap:6px; }
.nf-modern-links .btn.ghost {
  min-height:52px;
  display:flex;
  align-items:center;
  justify-content:flex-start;
  padding:14px 17px !important;
  border:1px solid transparent !important;
  border-radius:13px;
  color:#FFF8E8 !important;
  font-size:17px !important;
  font-weight:750;
  letter-spacing:.01em;
}
.nf-modern-links .btn.ghost:hover {
  background:rgba(247,196,28,.12) !important;
  border-color:rgba(247,196,28,.24) !important;
  transform:translateX(3px);
}
.nf-top-card {
  text-align:center;
  color:#FFFFFF;
  background:linear-gradient(145deg,#249FE8,#147FBE);
  border-color:#147FBE;
  transition:transform .18s ease,box-shadow .18s ease,background .18s ease,border-color .18s ease,color .18s ease;
}
.nf-top-card .nf-top-name,
.nf-top-card .nf-top-price {
  color:#FFFFFF;
}
.nf-top-card:hover,
.nf-top-card.selected {
  color:#17120E;
  background:#FFD447;
  border-color:#E1A100;
  transform:translateY(-6px);
  box-shadow:0 17px 34px rgba(189,126,0,.22);
}
.nf-top-card:hover .nf-top-name,
.nf-top-card:hover .nf-top-price,
.nf-top-card.selected .nf-top-name,
.nf-top-card.selected .nf-top-price {
  color:#17120E;
}
.nf-top-card.selected {
  border-color:#D99600;
  box-shadow:0 0 0 3px rgba(247,196,28,.26),0 15px 32px rgba(189,126,0,.20);
}
.nf-top-name {
  font-size:18px;
  line-height:1.25;
  font-weight:850;
  text-align:center;
}
.nf-top-price {
  margin-top:6px;
  color:#51463D;
  font-size:14px;
  font-weight:700;
  text-align:center;
}
.nf-top-badge,.nf-top-add { display:none !important; }
.nf-order-panel { overflow:visible; }
.nf-type-choice { z-index:8; overflow:visible; }
.nf-type-choice:hover,.nf-type-choice:focus-visible { z-index:30; }
.nf-type-choice::after {
  left:50%;
  right:auto;
  width:min(290px,calc(100vw - 54px));
  top:calc(100% + 10px);
  transform:translate(-50%,-3px);
  padding:13px 15px;
  border-radius:13px;
  background:#4F91C6;
  border:1px solid #3F7EAF;
  color:#FFFFFF;
  box-shadow:0 13px 28px rgba(46,112,163,.28);
  font-size:13px;
  line-height:1.5;
  text-align:center;
}
.nf-type-choice:hover::after,.nf-type-choice:focus-visible::after {
  transform:translate(-50%,0);
}
.nf-bundle-builder { overflow:visible; }
.nf-nonbundle-note {
  padding:24px 22px;
  border:2px solid #7CB4DC;
  border-radius:18px;
  background:linear-gradient(145deg,#EAF6FF,#F6FBFF);
  color:#153E5A;
  font-size:17px;
  font-weight:850;
  line-height:1.55;
  box-shadow:0 9px 22px rgba(79,145,198,.14);
}
.nf-cart-tray-toggle > span:last-child {
  padding:6px 10px;
  border:1px solid rgba(255,255,255,.48);
  border-radius:999px;
  background:rgba(255,255,255,.12);
}
@media (max-width:640px) {
  .nf-modern-links {
    top:calc(100% + 8px);
    right:8px;
    width:calc(100vw - 16px);
  }
  .nf-modern-links .btn.ghost {
    min-height:54px;
    font-size:17px !important;
    padding:15px 17px !important;
  }
  .nf-top-name { font-size:16px; }
  .nf-top-price { font-size:13px; }
  .nf-nonbundle-note { font-size:15px; padding:20px 17px; }
  .nf-type-choice::after {
    width:min(250px,calc(100vw - 44px));
    font-size:12.5px;
  }
}


/* GUIDED CART ACTION */
.nf-order-anchor {
  scroll-margin-top:110px;
}
.nf-guided-order-button {
  background:#FFF4CE !important;
  color:#23465D !important;
  border-color:#FFFFFF !important;
  box-shadow:0 7px 18px rgba(17,81,119,.22) !important;
  opacity:1 !important;
}
.nf-guided-order-button:hover {
  background:#FFFFFF !important;
  transform:translateY(-1px);
}
.nf-guided-order-button:disabled {
  background:#D9EAF5 !important;
  color:#66869A !important;
  border-color:rgba(255,255,255,.35) !important;
  box-shadow:none !important;
}


/* NAVIGATION + FULFILLMENT REFINEMENT */
.nf-modern-links {
  top:calc(100% + 10px) !important;
  right:18px !important;
  width:min(320px,calc(100vw - 36px)) !important;
  padding:10px !important;
  grid-template-columns:1fr !important;
  align-items:stretch !important;
}
.nf-modern-links.open {
  display:grid !important;
}
.nf-modern-links .btn.ghost {
  width:100% !important;
  min-height:50px !important;
  justify-content:flex-start !important;
  text-align:left !important;
  padding:13px 15px !important;
  font-size:17px !important;
  border-radius:12px !important;
}
.nf-fulfillment-section {
  margin-top:34px;
  padding:30px;
  border:2px solid #7CB4DC;
  border-radius:24px;
  background:
    radial-gradient(circle at 90% 10%,rgba(114,183,228,.18),transparent 28%),
    linear-gradient(145deg,#F7FBFF 0%,#EAF5FC 100%);
  box-shadow:0 14px 34px rgba(62,116,154,.14);
}
.nf-fulfillment-title {
  margin:8px 0 0;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:42px;
  line-height:.95;
  letter-spacing:.02em;
  color:#123F5C;
}
.nf-fulfillment-intro {
  margin:10px 0 18px;
  max-width:640px;
  color:#4F6A7C;
  font-size:15px;
  line-height:1.55;
  font-weight:600;
}
.nf-fulfillment-section .btn {
  background:#FFFFFF;
  border-color:#A7CBE4;
}
.nf-fulfillment-section .btn.on {
  background:linear-gradient(145deg,#7BB4DC,#4F91C6);
  color:#FFFFFF;
  border-color:#3F7EAF;
  box-shadow:0 8px 20px rgba(79,145,198,.24);
}
.nf-fulfillment-section .eyebrow {
  color:#3F6E8F;
}
@media (max-width:640px) {
  .nf-modern-links {
    right:8px !important;
    width:calc(100vw - 16px) !important;
  }
  .nf-fulfillment-section {
    margin-top:28px;
    padding:22px 17px;
    border-radius:20px;
  }
  .nf-fulfillment-title {
    font-size:35px;
  }
  .nf-fulfillment-intro {
    font-size:14px;
  }
}


/* ABOUT + GUIDANCE + ICON + BUNDLE POLISH */
.nf-modern-trust-icon {
  width:38px;
  height:38px;
  flex:0 0 38px;
  border-radius:0;
  background:transparent;
  color:#D58A00;
}
.nf-modern-trust-icon svg {
  width:35px;
  height:35px;
  fill:none;
  stroke:currentColor;
  stroke-width:1.8;
  stroke-linecap:round;
  stroke-linejoin:round;
  overflow:visible;
}
.nf-modern-trust-icon.nf-michigan-icon svg {
  fill:currentColor;
  stroke:currentColor;
  stroke-width:1.1;
}
.nf-bundle-promo-card img {
  object-fit:cover !important;
  object-position:center center !important;
  padding:0 !important;
  min-height:100% !important;
  transform:scale(1.06);
  background:#F4EEE7 !important;
}
.nf-continue-help {
  position:fixed;
  right:22px;
  bottom:124px;
  z-index:135;
  width:min(390px,calc(100vw - 30px));
  display:flex;
  align-items:flex-start;
  justify-content:space-between;
  gap:14px;
  padding:16px 17px;
  border:1px solid #7CB4DC;
  border-radius:16px;
  background:#F1F9FF;
  color:#153E5A;
  box-shadow:0 16px 38px rgba(23,79,119,.24);
}
.nf-continue-help > div {
  display:grid;
  gap:4px;
}
.nf-continue-help strong {
  font-size:13px;
  text-transform:uppercase;
  letter-spacing:.08em;
}
.nf-continue-help span {
  font-size:13.5px;
  line-height:1.5;
  font-weight:650;
}
.nf-continue-help button {
  width:30px;
  height:30px;
  flex:0 0 30px;
  border:1px solid #A7CBE4;
  border-radius:50%;
  background:#FFFFFF;
  color:#315E7A;
  font-size:20px;
  line-height:1;
  cursor:pointer;
}
.nf-about {
  align-items:start;
  grid-template-columns:minmax(330px,.9fr) minmax(0,1.1fr);
  gap:52px;
  padding-top:52px;
}
.nf-about-image {
  position:sticky;
  top:104px;
  min-height:0;
  margin:0;
  display:block;
  overflow:hidden;
  border-radius:26px;
  background:#F2ECE4;
  box-shadow:0 18px 42px rgba(48,34,23,.15);
}
.nf-about-image img {
  display:block;
  width:100%;
  height:auto;
  aspect-ratio:2 / 3;
  object-fit:cover;
  object-position:center top;
}
.nf-about-image figcaption {
  padding:14px 18px;
  color:#6F6258;
  background:#FFF9F0;
  font-size:12px;
  font-weight:750;
  text-align:center;
  letter-spacing:.05em;
  text-transform:uppercase;
}
.nf-about-copy h2 {
  font-size:56px;
  color:#17120E;
}
.nf-about-copy p {
  margin:0 0 17px;
  font-size:15px;
  line-height:1.78;
}
.nf-about-closing {
  margin-top:24px !important;
  padding:20px 22px;
  border-left:5px solid #F2AA00;
  border-radius:0 15px 15px 0;
  background:#FFF8DF;
  color:#3F321F !important;
  font-weight:750;
}
@media (max-width:760px) {
  .nf-about {
    grid-template-columns:1fr;
    gap:28px;
    padding-top:28px;
  }
  .nf-about-image {
    position:relative;
    top:auto;
    width:min(100%,520px);
    margin:0 auto;
  }
  .nf-about-copy h2 {
    font-size:43px;
  }
  .nf-continue-help {
    right:10px;
    bottom:112px;
    width:calc(100vw - 20px);
  }
}
@media (max-width:640px) {
  .nf-modern-trust-icon {
    width:30px;
    height:30px;
    flex-basis:30px;
  }
  .nf-modern-trust-icon svg {
    width:28px;
    height:28px;
  }
  .nf-bundle-promo-card img {
    transform:scale(1.1);
  }
}


/* EXACT TRUST ICON IMAGE STYLING */
.nf-modern-trust-icon-image {
  width:42px;
  height:42px;
  flex:0 0 42px;
  display:grid;
  place-items:center;
}
.nf-modern-trust-icon-image img {
  display:block;
  width:34px;
  height:34px;
  object-fit:contain;
}
@media (max-width:640px) {
  .nf-modern-trust-icon-image {
    width:34px;
    height:34px;
    flex-basis:34px;
  }
  .nf-modern-trust-icon-image img {
    width:27px;
    height:27px;
  }
}


/* FINAL TRUST ICON ASSETS */
.nf-modern-trust-icon-image {
  width:44px; height:44px; flex:0 0 44px;
  display:grid; place-items:center;
}
.nf-modern-trust-icon-image img {
  display:block; width:40px; height:40px; object-fit:contain;
}
@media (max-width:640px) {
  .nf-modern-trust-icon-image { width:34px; height:34px; flex-basis:34px; }
  .nf-modern-trust-icon-image img { width:31px; height:31px; }
}


/* MARKET PICKUP ADMIN */
.nf-market-pickup-card { position:relative; overflow:hidden; }
.nf-market-pickup-banner {
  display:inline-flex; align-items:center; padding:7px 10px; border-radius:999px;
  background:#153E5A; color:#FFFFFF; font-size:10px; font-weight:900; letter-spacing:.13em;
}
.nf-market-location {
  display:grid; gap:3px; margin-top:9px; padding:12px 13px; border-radius:12px;
  background:#EDF7FE; border:1px solid #A7CBE4; color:#153E5A;
}
.nf-market-location strong { font-size:15px; }
.nf-market-location span { font-size:12.5px; font-weight:650; }
.nf-noshow-status {
  margin-top:11px; padding:9px 11px; border-radius:10px;
  background:#F5F7F8; color:#587080; font-size:12px; font-weight:750;
}
.nf-noshow-status.warning { background:#FFF8DF; color:#806018; }
.nf-noshow-status.final { background:#FFF0EF; color:#922E28; }


/* ADMIN-CONTROLLED TOP PICKS */
.nf-top-tagline {
  margin-top:5px;
  min-height:17px;
  color:#8B640C;
  font-size:11px;
  font-weight:800;
  text-transform:uppercase;
  letter-spacing:.07em;
}
.nf-top-image-placeholder {
  width:100%;
  aspect-ratio:1/1;
  display:grid;
  place-items:center;
  padding:18px;
  border-radius:14px;
  color:#FFFFFF;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:20px;
  text-align:center;
}
.nf-admin-hero-editor {
  display:grid;
  grid-template-columns:minmax(260px,.9fr) minmax(0,1.1fr);
  gap:20px;
  align-items:start;
  padding:16px;
}
.nf-admin-hero-preview {
  min-height:300px;
  display:grid;
  place-items:center;
  overflow:hidden;
  padding:18px;
  border:1px solid #E6D8C3;
  border-radius:18px;
  background:
    radial-gradient(circle at 50% 52%,rgba(247,196,28,.18),transparent 44%),
    linear-gradient(145deg,#FFF9E9,#FFFFFF);
}
.nf-admin-hero-preview img {
  width:100%;
  height:100%;
  max-height:330px;
  object-fit:contain;
}
.nf-admin-hero-controls {
  display:grid;
  gap:14px;
}
.nf-admin-hero-controls label > span {
  display:block;
  margin-bottom:7px;
  color:#7B5821;
  font-size:11px;
  font-weight:800;
  text-transform:uppercase;
  letter-spacing:.1em;
}
.nf-admin-hero-guidance {
  margin:0;
  color:#6F6258;
  font-size:12.5px;
  line-height:1.6;
}
.nf-admin-hero-actions {
  display:flex;
  justify-content:flex-end;
  flex-wrap:wrap;
  gap:8px;
}
.nf-admin-hero-actions .btn {
  padding:11px 14px;
}
@media (max-width:700px) {
  .nf-admin-hero-editor {
    grid-template-columns:1fr;
  }
  .nf-admin-hero-preview {
    min-height:220px;
  }
  .nf-admin-hero-actions {
    justify-content:stretch;
  }
  .nf-admin-hero-actions .btn {
    flex:1 1 180px;
  }
}

.nf-admin-top-picks-list {
  display:grid;
  gap:12px;
}
.nf-admin-top-pick-card {
  display:grid;
  grid-template-columns:76px 130px minmax(0,1fr);
  gap:14px;
  align-items:start;
  padding:14px;
}
.nf-admin-top-pick-order {
  display:grid;
  justify-items:center;
  gap:8px;
}
.nf-admin-top-pick-order .num {
  font-size:24px;
  color:#4A3313;
}
.nf-admin-top-pick-order > div {
  display:flex;
  gap:4px;
}
.nf-admin-top-pick-order .btn {
  width:30px;
  height:30px;
  padding:0;
}
.nf-admin-top-pick-preview {
  width:130px;
  height:130px;
  display:grid;
  place-items:center;
  overflow:hidden;
  border-radius:15px;
  border:1px solid #E6D8C3;
  background:linear-gradient(145deg,#FFF9E9,#FFFFFF);
  color:#9A8D79;
  font-size:11px;
  text-align:center;
}
.nf-admin-top-pick-preview img {
  width:100%;
  height:100%;
  object-fit:contain;
  padding:7px;
}
.nf-admin-top-pick-fields {
  display:grid;
  gap:10px;
}
.nf-admin-top-pick-fields label > span {
  display:block;
  margin-bottom:5px;
  color:#7B5821;
  font-size:10px;
  font-weight:800;
  text-transform:uppercase;
  letter-spacing:.1em;
}
.nf-admin-top-pick-fields select {
  width:100%;
  min-height:44px;
  padding:10px 12px;
  border:1.5px solid #CDB58D;
  border-radius:12px;
  background:#FFFFFF;
  font:inherit;
}
.nf-admin-top-pick-upload input {
  padding:9px;
  font-size:12px;
}
.nf-admin-top-pick-upload small {
  display:block;
  margin-top:5px;
  color:#8C7C70;
  font-size:10.5px;
  line-height:1.4;
}
.nf-admin-top-pick-toggle {
  display:flex;
  align-items:center;
  gap:8px;
}
.nf-admin-top-pick-toggle input {
  width:18px;
  height:18px;
}
.nf-admin-top-pick-toggle > span {
  margin:0 !important;
  color:#4A3313 !important;
  font-size:12px !important;
  letter-spacing:0 !important;
  text-transform:none !important;
}
.nf-admin-top-pick-actions {
  display:flex;
  justify-content:flex-end;
  gap:7px;
}
.nf-admin-top-pick-actions .btn {
  padding:8px 10px;
  font-size:11px;
}
.nf-admin-top-pick-footer {
  position:sticky;
  bottom:0;
  display:flex;
  justify-content:space-between;
  gap:10px;
  margin-top:16px;
  padding:14px;
  border:1px solid #E6D8C3;
  border-radius:15px;
  background:rgba(255,255,255,.96);
  box-shadow:0 -8px 24px rgba(74,51,19,.08);
}
.nf-admin-top-pick-footer .btn {
  padding:12px 16px;
}
@media (max-width:700px) {
  .nf-admin-top-pick-card {
    grid-template-columns:56px minmax(0,1fr);
  }
  .nf-admin-top-pick-preview {
    width:100%;
    height:150px;
  }
  .nf-admin-top-pick-fields {
    grid-column:1 / -1;
  }
}


/* DRIZZLE PROMO + FINAL ORDER REVIEW */
.nf-drizzle-promo-card img {
  object-fit:cover !important;
  object-position:center center !important;
  padding:0 !important;
  min-height:100% !important;
  transform:scale(1.06);
  background:#F4EEE7 !important;
}
.nf-details-continue {
  width:100%;
  margin-top:18px;
  padding:15px 18px;
  font-size:15px;
}
.nf-final-review {
  position:fixed;
  inset:0;
  z-index:300;
  overflow-x:hidden;
  overflow-y:auto;
  overscroll-behavior:contain;
  -webkit-overflow-scrolling:touch;
  padding:28px 18px;
  background:#24A0ED;
}
.nf-final-review-shell {
  width:min(980px,100%);
  min-height:calc(100dvh - 56px);
  margin:0 auto;
  display:flex;
  flex-direction:column;
  padding:28px;
  border:1px solid rgba(255,255,255,.5);
  border-radius:26px;
  background:linear-gradient(160deg,#2FA8EF 0%,#168ED7 100%);
  box-shadow:0 24px 70px rgba(10,74,113,.34);
}
.nf-final-review-header {
  display:flex;
  align-items:flex-start;
  justify-content:space-between;
  gap:22px;
  color:#FFFFFF;
}
.nf-final-review-eyebrow {
  font-size:11px;
  font-weight:900;
  letter-spacing:.16em;
  text-transform:uppercase;
  color:#FFF4CE;
}
.nf-final-review-header h2 {
  margin:8px 0 0;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:52px;
  line-height:.95;
  letter-spacing:.02em;
}
.nf-final-review-header p {
  max-width:650px;
  margin:10px 0 0;
  color:rgba(255,255,255,.88);
  font-size:14px;
  line-height:1.6;
}
.nf-final-review-close {
  width:44px;
  height:44px;
  flex:0 0 44px;
  border:1px solid rgba(255,255,255,.55);
  border-radius:50%;
  background:rgba(255,255,255,.12);
  color:#FFFFFF;
  font-size:28px;
  cursor:pointer;
}
.nf-final-review-grid {
  display:grid;
  grid-template-columns:1.25fr .75fr;
  gap:14px;
  margin-top:24px;
}
.nf-final-review-card {
  position:relative;
  padding:19px;
  border:1px solid rgba(255,255,255,.48);
  border-radius:18px;
  background:rgba(255,255,255,.96);
  box-shadow:0 10px 28px rgba(13,84,126,.14);
}
.nf-final-review-label {
  margin-bottom:13px;
  color:#2C698F;
  font-size:10px;
  font-weight:900;
  letter-spacing:.14em;
  text-transform:uppercase;
}
.nf-final-review-items {
  display:grid;
  gap:9px;
}
.nf-final-review-item {
  display:grid;
  grid-template-columns:11px minmax(0,1fr) auto;
  align-items:center;
  gap:10px;
  padding:10px 0;
  border-bottom:1px solid #DFEAF1;
}
.nf-final-review-item:last-child { border-bottom:0; }
.nf-final-review-dot {
  width:11px;
  height:11px;
  border-radius:50%;
}
.nf-final-review-item > div:nth-child(2) {
  display:grid;
  min-width:0;
}
.nf-final-review-item strong {
  color:#173C52;
  font-size:14px;
}
.nf-final-review-item span {
  margin-top:3px;
  color:#69808E;
  font-size:11.5px;
}
.nf-final-review-quantity {
  display:flex !important;
  align-items:center;
  gap:9px;
}
.nf-final-review-quantity button {
  width:31px;
  height:31px;
  border:1px solid #8FC4E4;
  border-radius:50%;
  background:#EAF7FF;
  color:#195E88;
  font-size:17px;
  cursor:pointer;
}
.nf-final-review-quantity b {
  min-width:18px;
  text-align:center;
  color:#173C52;
}
.nf-final-review-savings {
  margin-top:11px;
  padding:10px 12px;
  border-radius:10px;
  background:#FFF6D8;
  color:#7B5B0D;
  font-size:12px;
  font-weight:850;
  text-align:right;
}
.nf-final-review-detail {
  display:grid;
  gap:6px;
  color:#657A87;
  font-size:13px;
  line-height:1.5;
}
.nf-final-review-detail strong {
  color:#173C52;
  font-size:16px;
}
.nf-final-review-notes {
  margin-top:4px;
  padding-top:8px;
  border-top:1px solid #DFEAF1;
  font-style:italic;
}
.nf-final-review-edit {
  margin-top:15px;
  padding:0;
  border:0;
  background:transparent;
  color:#247BAA;
  font-weight:800;
  cursor:pointer;
}
.nf-final-review-price-row {
  display:flex;
  justify-content:space-between;
  gap:14px;
  padding:7px 0;
  color:#5F7481;
  font-size:13px;
}
.nf-final-review-price-row strong { color:#173C52; }
.nf-final-review-grand-total {
  display:flex;
  align-items:end;
  justify-content:space-between;
  gap:14px;
  margin-top:11px;
  padding-top:14px;
  border-top:2px solid #B9D9EC;
  color:#173C52;
  font-weight:850;
}
.nf-final-review-grand-total strong {
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:42px;
  line-height:.9;
  color:#0C6DA6;
}
.nf-final-review-actions {
  display:flex;
  justify-content:flex-end;
  gap:11px;
  margin-top:auto;
  padding-top:22px;
}
.nf-final-review-back,
.nf-final-review-place {
  min-height:50px;
  padding:13px 22px;
  border-radius:13px;
  font:inherit;
  font-weight:850;
  cursor:pointer;
}
.nf-final-review-back {
  border:1px solid rgba(255,255,255,.62);
  background:rgba(255,255,255,.14);
  color:#FFFFFF;
}
.nf-final-review-place {
  min-width:190px;
  border:1px solid #D29000;
  background:linear-gradient(145deg,#FFE073,#F7C41C);
  color:#1B1005;
  box-shadow:0 10px 24px rgba(80,57,0,.22);
}
.nf-final-review-place:disabled {
  opacity:.55;
  cursor:not-allowed;
}

/* FINAL REVIEW ACCESSIBLE TYPE SCALE
   Keep essential checkout copy at 16px or larger.
   Small uppercase labels remain 14px with increased spacing and weight. */
.nf-final-review-eyebrow,
.nf-final-review-label {
  font-size:14px;
  line-height:1.35;
}

.nf-final-review-header p {
  font-size:16px;
  line-height:1.65;
}

.nf-final-review-item strong {
  font-size:16px;
  line-height:1.45;
}

.nf-final-review-item span {
  font-size:15px;
  line-height:1.5;
}

.nf-final-review-savings {
  font-size:15px;
  line-height:1.5;
}

.nf-final-review-detail,
.nf-final-review-price-row {
  font-size:16px;
  line-height:1.6;
}

.nf-final-review-notes {
  font-size:16px;
  line-height:1.6;
}

.nf-final-review-edit {
  min-height:44px;
  font-size:16px;
  line-height:1.4;
}

.nf-final-review-back,
.nf-final-review-place {
  font-size:16px;
  line-height:1.35;
}

.nf-final-review .err,
.nf-final-review .nf-review-type-alert {
  font-size:16px;
  line-height:1.6;
}

@media (max-width:700px) {
  .nf-final-review-back,
  .nf-final-review-place {
    font-size:16px;
  }
}
@media (max-width:700px) {
  .nf-final-review {
    padding:0;
  }
  .nf-final-review-shell {
    min-height:100vh;
    padding:20px 14px 24px;
    border:0;
    border-radius:0;
  }
  .nf-final-review-header h2 {
    font-size:40px;
  }
  .nf-final-review-grid {
    grid-template-columns:1fr;
  }
  .nf-final-review-actions {
    position:sticky;
    bottom:0;
    margin:18px -14px -24px;
    padding:13px 14px calc(13px + env(safe-area-inset-bottom));
    background:#147FBE;
    box-shadow:0 -8px 24px rgba(8,74,113,.24);
  }
  .nf-final-review-back,
  .nf-final-review-place {
    flex:1;
    min-width:0;
    padding:12px 10px;
    font-size:13px;
  }
}


/* MOBILE HORIZONTAL PAGE LOCK */
html,
body,
#root {
  width:100%;
  max-width:100%;
  overflow-x:hidden;
  overscroll-behavior-x:none;
}

@supports (overflow:clip) {
  html,
  body,
  #root {
    overflow-x:clip;
  }
}

body {
  margin:0;
}

.nf {
  width:100%;
  max-width:100%;
  overflow-x:hidden;
  touch-action:pan-y;
}

@supports (overflow:clip) {
  .nf {
    overflow-x:clip;
  }
}

.nf img,
.nf svg,
.nf video,
.nf canvas {
  max-width:100%;
}

/* CLICK + LAYOUT STABILITY */
html {
  overflow-y:scroll;
}
.nf,
.nf-order-panel,
.nf-bundle-builder,
.nf-pick-card,
.nf-top-card,
.nf-cart-tray {
  overflow-anchor:none;
}
.nf button {
  touch-action:manipulation;
}
.nf-reveal-visible {
  will-change:auto !important;
}


/* HONEY CLUB + ORDER HELP REFINEMENT */
.nf-club-intro {
  padding:34px;
  border-radius:24px;
  background:linear-gradient(145deg,#FFFFFF,#F7FBFE);
  border:1px solid #DCEAF3;
  box-shadow:0 14px 34px rgba(32,86,122,.09);
}
.nf-club-page-title,
.nf-club-section-title {
  margin:9px 0 14px;
  font-family:'Bebas Neue',Impact,sans-serif;
  color:#17120E;
  line-height:.95;
  letter-spacing:.015em;
}
.nf-club-page-title { font-size:clamp(42px,6vw,66px); }
.nf-club-section-title { font-size:clamp(35px,5vw,49px); margin-top:30px; }
.nf-club-intro p {
  margin:0;
  max-width:790px;
  color:#5B5148;
  font-size:17px;
  line-height:1.75;
}
.nf-club-benefits {
  margin:22px 0 30px;
  padding:28px;
  border-radius:24px;
  color:#FFFFFF;
  background:linear-gradient(145deg,#249FE8,#147FBE);
  box-shadow:0 16px 36px rgba(20,127,190,.24);
}
.nf-club-benefits-heading {
  margin-bottom:18px;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:31px;
  line-height:1;
}
.nf-club-benefit {
  display:grid;
  grid-template-columns:54px minmax(0,1fr);
  align-items:center;
  gap:15px;
  padding:15px 0;
  border-top:1px solid rgba(255,255,255,.22);
  animation:nfClubBenefitIn .65s cubic-bezier(.22,1,.36,1) both;
  animation-delay:var(--nf-benefit-delay,0ms);
}
.nf-club-benefit:first-of-type { border-top:0; }
.nf-club-benefit-icon {
  width:48px;
  height:48px;
  display:grid;
  place-items:center;
  border-radius:15px;
  color:#FFF4B8;
  background:rgba(255,255,255,.13);
  border:1px solid rgba(255,255,255,.3);
}
.nf-club-benefit-icon svg { width:29px; height:29px; }
.nf-club-benefit strong { display:block; font-size:17px; line-height:1.35; }
.nf-club-benefit p {
  margin:3px 0 0;
  color:rgba(255,255,255,.86);
  font-size:15px;
  line-height:1.55;
}
.nf-club-plan-contents {
  margin-top:4px;
  color:#147FBE;
  font-size:15px;
  line-height:1.45;
  font-weight:750;
}
.nf-club-preferences {
  margin-top:30px;
  padding:28px;
  border:1px solid #DCEAF3;
  border-radius:24px;
  background:linear-gradient(145deg,#F7FBFE,#FFFFFF);
  box-shadow:0 12px 30px rgba(32,86,122,.08);
}
.nf-club-choice-grid {
  display:grid;
  grid-template-columns:1fr 1fr;
  gap:12px;
}
.nf-club-choice {
  min-height:112px;
  padding:18px;
  border:1.5px solid #BCD8E9;
  border-radius:17px;
  background:#FFFFFF;
  color:#17120E;
  text-align:left;
  cursor:pointer;
}
.nf-club-choice.selected {
  border-color:#147FBE;
  background:#EAF6FD;
  box-shadow:0 0 0 3px rgba(36,160,237,.16);
}
.nf-club-choice strong {
  display:block;
  color:#147FBE;
  font-size:18px;
}
.nf-club-choice span {
  display:block;
  margin-top:6px;
  color:#5D5148;
  font-size:14px;
  line-height:1.5;
}
.nf-club-preference-label {
  margin:24px 0 10px;
  font-size:16px;
  font-weight:850;
}
.nf-club-preference-chips {
  display:flex;
  flex-wrap:wrap;
  gap:8px;
}
.nf-club-preference-chips button {
  min-height:42px;
  padding:9px 14px;
  border:1px solid #BCD8E9;
  border-radius:999px;
  background:#FFFFFF;
  color:#49667B;
  font:inherit;
  font-size:14px;
  font-weight:750;
  cursor:pointer;
}
.nf-club-preference-chips button.selected {
  background:#147FBE;
  border-color:#147FBE;
  color:#FFFFFF;
}
.nf-club-request-field {
  display:grid;
  gap:8px;
  margin-top:22px;
}
.nf-club-request-field > span {
  font-size:15px;
  font-weight:850;
}
.nf-club-preference-note {
  margin:9px 0 0;
  color:#74685F;
  font-size:13px;
  line-height:1.5;
}
.nf-admin-flavor-preferences {
  display:grid;
  gap:3px;
  margin-top:9px;
  padding:10px 11px;
  border-radius:11px;
  background:#EEF8FE;
  color:#315E7B;
  font-size:12px;
  line-height:1.45;
}
.nf-admin-flavor-preferences em {
  color:#5D5148;
  font-style:normal;
}
.nf-club-reveal,
.nf-help-reveal {
  animation:nfClubPageIn .75s cubic-bezier(.22,1,.36,1) both;
  animation-delay:var(--nf-club-delay,0ms);
}
@keyframes nfClubPageIn {
  from { opacity:0; transform:translate3d(0,20px,0); }
  to { opacity:1; transform:translate3d(0,0,0); }
}
@keyframes nfClubBenefitIn {
  from { opacity:0; transform:translate3d(-16px,0,0); }
  to { opacity:1; transform:translate3d(0,0,0); }
}
.nf-help-page {
  padding-top:34px;
  padding-bottom:70px;
}
.nf-help-hero {
  padding:32px;
  border-radius:24px;
  color:#FFFFFF;
  background:linear-gradient(145deg,#249FE8,#147FBE);
  box-shadow:0 16px 36px rgba(20,127,190,.22);
}
.nf-help-hero .display { color:#FFFFFF !important; font-size:42px !important; }
.nf-help-hero p {
  margin:10px 0 0 !important;
  color:rgba(255,255,255,.88) !important;
  font-size:16px !important;
  line-height:1.7 !important;
}
.nf-help-options {
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:12px;
  margin-top:18px;
}
.nf-help-option {
  min-height:118px;
  padding:19px;
  border:1px solid #DCEAF3;
  border-radius:18px;
  background:#FFFFFF;
  color:#17120E;
  text-align:left;
  cursor:pointer;
  box-shadow:0 9px 22px rgba(32,86,122,.07);
  animation:nfClubPageIn .65s cubic-bezier(.22,1,.36,1) both;
}
.nf-help-option.selected {
  border-color:#147FBE;
  background:#EAF6FD;
  box-shadow:0 0 0 3px rgba(36,160,237,.14);
}
.nf-help-option > div:first-child {
  color:#147FBE;
  font-size:17px !important;
  font-weight:850 !important;
}
.nf-help-option > div:last-child {
  margin-top:6px !important;
  color:#5D5148 !important;
  font-size:14px !important;
  line-height:1.55 !important;
}
.nf-help-form {
  margin-top:18px;
  padding:28px;
  border:1px solid #DCEAF3;
  border-radius:24px;
  background:#FFFFFF;
  box-shadow:0 12px 30px rgba(32,86,122,.08);
}
.nf-help-form h2 {
  margin:7px 0 18px;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:38px;
}
@media (max-width:700px) {
  .nf-club-intro,
  .nf-club-benefits,
  .nf-club-preferences,
  .nf-help-hero,
  .nf-help-form {
    padding:22px 18px;
  }
  .nf-club-intro p { font-size:16px; }
  .nf-club-choice-grid,
  .nf-help-options { grid-template-columns:1fr; }
  .nf-club-benefit {
    grid-template-columns:46px minmax(0,1fr);
    gap:12px;
  }
  .nf-club-benefit-icon { width:43px; height:43px; }
}
@media (prefers-reduced-motion:reduce) {
  .nf-club-reveal,
  .nf-help-reveal,
  .nf-club-benefit,
  .nf-help-option {
    animation:none !important;
  }
}

/* ABOUT STORY, DOCK, AND PAGE BUTTON CONSISTENCY */
.nf-back-to-shop {
  padding:6px 12px !important;
  font-size:12px !important;
  color:#FFF8E8 !important;
  border:1px solid rgba(255,255,255,.18) !important;
  border-radius:10px !important;
  background:rgba(255,255,255,.07) !important;
  box-shadow:none !important;
}
.nf-back-to-shop:hover {
  background:rgba(255,255,255,.13) !important;
  border-color:rgba(247,196,28,.34) !important;
}
.nf-story-gallery {
  position:relative;
  min-height:590px;
  align-self:start;
}
.nf-story-photo {
  margin:0;
  overflow:hidden;
  border-radius:24px;
  background:#F7F1E8;
  border:1px solid #E5DACB;
  box-shadow:0 18px 38px rgba(45,31,20,.15);
}
.nf-story-photo img {
  width:100%;
  height:100%;
  display:block;
  object-fit:cover;
}
.nf-story-photo figcaption {
  padding:11px 14px;
  color:#6A5B50;
  background:#FFFFFF;
  font-size:12px;
  font-weight:750;
  line-height:1.4;
}
.nf-story-photo-primary {
  position:absolute;
  left:0;
  top:0;
  width:78%;
  height:430px;
}
.nf-story-photo-secondary {
  position:absolute;
  right:0;
  bottom:0;
  width:62%;
  height:315px;
  border:7px solid #FFFFFF;
}
.nf-story-copy h2 {
  font-size:54px;
}
.nf-story-opening {
  color:#147FBE !important;
  font-size:19px !important;
  line-height:1.6 !important;
  font-weight:850 !important;
}
.nf-story-closing {
  margin-top:18px !important;
  padding-top:18px;
  border-top:1px solid #E4D9CB;
  color:#17120E !important;
  font-weight:750;
}
.nf-difference-dock-inner {
  justify-items:center;
}
.nf-difference-tabs-grid {
  width:min(940px,100%);
  display:grid;
  grid-template-columns:repeat(5,minmax(0,1fr));
  gap:8px;
  overflow:visible;
}
.nf-difference-tabs-grid button {
  width:100%;
  min-width:0;
  white-space:normal;
  text-align:center;
}
.nf-difference-socials {
  display:flex;
  justify-content:center;
  align-items:center;
  gap:9px;
  margin-top:2px;
  color:#FFFFFF;
}
.nf-difference-socials > span {
  margin-right:2px;
  font-size:12px;
  font-weight:850;
  letter-spacing:.08em;
  text-transform:uppercase;
}
.nf-difference-socials a {
  width:38px;
  height:38px;
  padding:0;
  display:grid;
  place-items:center;
  border-radius:50%;
  background:#FFF4CE;
  color:#23465D;
  border:1px solid #FFF4CE;
}
.nf-difference-socials svg {
  width:19px;
  height:19px;
  stroke:currentColor;
  stroke-width:2;
}
@media (max-width:700px) {
  .nf-story-gallery {
    min-height:475px;
  }
  .nf-story-photo-primary {
    width:88%;
    height:345px;
  }
  .nf-story-photo-secondary {
    width:68%;
    height:245px;
  }
  .nf-story-copy h2 {
    font-size:45px;
  }
  .nf-difference-tabs-grid {
    grid-template-columns:repeat(5,minmax(98px,1fr));
    overflow-x:auto;
    justify-content:start;
    padding-bottom:3px;
  }
}

/* FINAL STABILITY: SINGLE BUNDLE DEMO, CLEAN HERO, TOP PICKS, AND REVIEW */
.nf-top-card,
.nf-top-card:hover {
  color:#17120E !important;
  background:linear-gradient(145deg,#FFE27A,#F7C41C) !important;
  border-color:#E1A100 !important;
}
.nf-top-card:hover {
  transform:translateY(-3px);
  box-shadow:0 14px 30px rgba(189,126,0,.18) !important;
}
.nf-top-card .nf-top-name,
.nf-top-card .nf-top-price,
.nf-top-card:hover .nf-top-name,
.nf-top-card:hover .nf-top-price {
  color:#17120E !important;
}
.nf-top-card.selected {
  color:#173C52 !important;
  background:linear-gradient(145deg,#A9D5ED,#82BBDD) !important;
  border-color:#6FAFD5 !important;
  box-shadow:0 0 0 3px rgba(79,145,198,.18),0 16px 32px rgba(79,145,198,.18) !important;
}
.nf-top-card.selected .nf-top-name,
.nf-top-card.selected .nf-top-price {
  color:#173C52 !important;
}
.nf-top-badge,
.nf-top-card:hover .nf-top-badge {
  background:#173C52 !important;
  color:#FFF4B8 !important;
  border-color:#173C52 !important;
}
.nf-top-card.selected .nf-top-badge {
  background:#FFF0A8 !important;
  color:#173C52 !important;
  border-color:#D5A600 !important;
}
.nf-layered-hero-title {
  min-height:auto !important;
  display:flex !important;
  flex-direction:column;
  align-items:flex-start;
  gap:0;
  overflow:visible;
}
.nf-layered-hero-title .nf-hero-topline {
  position:relative;
  z-index:3;
  display:block;
  margin:0;
  transform:none !important;
  color:#17120E;
  line-height:.88;
}
.nf-layered-hero-title .nf-hero-honey-word {
  position:relative !important;
  left:auto !important;
  top:auto !important;
  z-index:1;
  display:block;
  width:100%;
  margin:-2px 0 -5px;
  color:rgba(82,146,188,.48);
  font-size:clamp(118px,14vw,196px);
  line-height:.73;
  letter-spacing:-.035em;
  transform:scaleX(1.07);
  transform-origin:left center;
  white-space:nowrap;
}
.nf-layered-hero-title .nf-hero-bottomline {
  position:relative;
  z-index:3;
  display:block;
  margin:0 !important;
  color:#D88D00;
  line-height:.9;
}
.nf-review-type-buttons button:disabled {
  cursor:not-allowed;
  background:#F1F2F3 !important;
  border-color:#D8DADD !important;
  color:#8A8F93 !important;
  opacity:1;
}
@media (max-width:700px) {
  .nf-layered-hero-title .nf-hero-honey-word {
    margin:2px 0 0;
    font-size:clamp(88px,26vw,122px);
    transform:scaleX(1.03);
  }
  .nf-layered-hero-title .nf-hero-topline,
  .nf-layered-hero-title .nf-hero-bottomline {
    line-height:.94;
  }
}

/* TYPE CHOICE, HERO, TOP PICKS, AND SPUN AVAILABILITY REFINEMENT */
.nf-top-card {
  color:#17120E !important;
  background:linear-gradient(145deg,#FFE27A,#F7C41C) !important;
  border-color:#E1A100 !important;
}
.nf-top-card .nf-top-name,
.nf-top-card .nf-top-price {
  color:#17120E !important;
}
.nf-top-card:hover,
.nf-top-card.selected {
  color:#173C52 !important;
  background:linear-gradient(145deg,#A9D5ED,#82BBDD) !important;
  border-color:#6FAFD5 !important;
  box-shadow:0 17px 34px rgba(79,145,198,.20) !important;
}
.nf-top-card:hover .nf-top-name,
.nf-top-card:hover .nf-top-price,
.nf-top-card.selected .nf-top-name,
.nf-top-card.selected .nf-top-price {
  color:#173C52 !important;
}
.nf-top-badge {
  background:#173C52 !important;
  color:#FFF4B8 !important;
  border-color:#173C52 !important;
}
.nf-top-card:hover .nf-top-badge,
.nf-top-card.selected .nf-top-badge {
  background:#FFF0A8 !important;
  color:#173C52 !important;
  border-color:#D5A600 !important;
}
.nf-modern-kicker {
  position:relative;
  z-index:4;
}
.nf-layered-hero-title {
  margin-top:3px;
}
.nf-layered-hero-title .nf-hero-topline {
  color:#17120E;
  transform:translateY(-8px);
}
.nf-layered-hero-title .nf-hero-honey-word {
  top:50px;
  color:rgba(92,157,198,.42);
  font-size:clamp(132px,15.5vw,210px);
  letter-spacing:-.035em;
  transform:scaleX(1.08);
  transform-origin:left center;
}
.nf-layered-hero-title .nf-hero-bottomline {
  margin-top:94px;
}
.nf-modern-subtitle {
  display:grid;
  gap:3px;
}
.nf-modern-subtitle strong {
  color:#4F91C6;
  font-weight:850;
}
.nf-modern-hero-image {
  border-radius:28px 0 0 28px;
}
.nf-type-selector-section {
  padding:18px 0 4px;
  background:#FFFFFF;
}
.nf-type-section-heading {
  align-items:center;
  margin-top:10px;
}
.nf-type-info-link {
  border:0;
  background:transparent;
  color:#147FBE;
  font:inherit;
  font-size:13px;
  font-weight:800;
  text-decoration:underline;
  text-underline-offset:3px;
  cursor:pointer;
}
.nf-type-choice-grid {
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:14px;
}
.nf-type-choice-card {
  min-height:116px;
  display:flex;
  align-items:center;
  gap:15px;
  padding:19px;
  border:1.5px solid #BCD8E9;
  border-radius:20px;
  background:linear-gradient(145deg,#FFFFFF,#F7FBFE);
  color:#17120E;
  text-align:left;
  cursor:pointer;
  box-shadow:0 9px 22px rgba(32,86,122,.07);
}
.nf-type-choice-card.selected {
  border-color:#147FBE;
  background:#EAF6FD;
  box-shadow:0 0 0 3px rgba(36,160,237,.14),0 11px 24px rgba(32,86,122,.09);
}
.nf-type-choice-card.unavailable {
  background:#F2F3F4;
  border-color:#D8DADD;
  color:#777D82;
  cursor:not-allowed;
}
.nf-type-choice-icon {
  width:52px;
  height:52px;
  flex:0 0 52px;
  display:grid;
  place-items:center;
  border-radius:16px;
  background:#EAF6FD;
}
.nf-type-choice-card.unavailable .nf-type-choice-icon {
  filter:grayscale(1);
  opacity:.55;
}
.nf-type-choice-card strong {
  display:block;
  color:#174F72;
  font-size:19px;
}
.nf-type-choice-card small {
  display:block;
  margin-top:5px;
  color:#667783;
  font-size:14px;
  line-height:1.4;
}
.nf-type-question {
  color:#147FBE;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:34px;
}
.nf-type-notice {
  margin-top:12px;
  display:flex;
  align-items:flex-start;
  justify-content:space-between;
  gap:12px;
  padding:13px 15px;
  border:1px solid #72B7E4;
  border-radius:14px;
  background:#EEF8FE;
  color:#315E7B;
  font-size:14px;
  line-height:1.55;
}
.nf-type-notice button {
  border:0;
  background:transparent;
  color:#147FBE;
  font-size:20px;
  cursor:pointer;
}
.nf-review-type-alert,
.nf-review-type-help {
  margin:10px 0 12px;
  padding:12px 13px;
  border-radius:13px;
  font-size:13px;
  line-height:1.5;
}
.nf-review-type-alert {
  display:grid;
  gap:3px;
  border:1px solid #72B7E4;
  background:#EEF8FE;
  color:#315E7B;
}
.nf-review-type-help {
  border:1px solid #E0A400;
  background:#FFF8D8;
  color:#634C00;
}
.nf-review-item-copy {
  min-width:0;
}
.nf-review-type-buttons {
  display:flex;
  flex-wrap:wrap;
  gap:6px;
  margin-top:8px;
}
.nf-review-type-buttons button {
  min-width:82px;
  padding:7px 9px;
  border:1px solid #BCD8E9;
  border-radius:999px;
  background:#FFFFFF;
  color:#315E7B;
  font:inherit;
  font-size:12px;
  font-weight:800;
  cursor:pointer;
}
.nf-review-type-buttons button.selected {
  background:#147FBE;
  border-color:#147FBE;
  color:#FFFFFF;
}
.nf-review-type-buttons button[aria-disabled="true"] {
  background:#F1F2F3;
  border-color:#D8DADD;
  color:#8A8F93;
}
.nf-review-type-buttons small {
  display:block;
  margin-top:1px;
  font-size:9px;
}
.nf-admin-spun-card {
  display:grid;
  gap:13px;
  margin:12px 0 18px;
  padding:18px;
  border:2px solid #72B7E4;
  border-radius:18px;
  background:#F7FBFE;
}
.nf-admin-spun-card h3 {
  margin:5px 0 7px;
  color:#174F72;
  font-size:20px;
}
.nf-admin-spun-card p {
  margin:0;
  color:#5D7180;
  font-size:13px;
  line-height:1.55;
}
.nf-admin-spun-toggle {
  display:flex;
  align-items:center;
  gap:9px;
  color:#174F72;
  font-size:14px;
  font-weight:800;
}
.nf-admin-spun-toggle input {
  width:20px;
  height:20px;
}
@media (max-width:700px) {
  .nf-layered-hero-title .nf-hero-topline {
    transform:translateY(-3px);
  }
  .nf-layered-hero-title .nf-hero-honey-word {
    top:52px;
    font-size:clamp(100px,30vw,142px);
    transform:scaleX(1.04);
  }
  .nf-layered-hero-title .nf-hero-bottomline {
    margin-top:78px;
  }
  .nf-type-choice-grid {
    grid-template-columns:1fr;
  }
  .nf-modern-hero-image {
    border-radius:22px 0 0 22px;
  }
  .nf-final-review-item {
    grid-template-columns:10px minmax(0,1fr);
  }
  .nf-final-review-quantity {
    grid-column:2;
    justify-self:start;
  }
}

/* VISUAL POLISH: TOP PICKS, CLUB, HERO, BUNDLES, CART, AND BUTTONS */
.nf-top-card {
  background:linear-gradient(145deg,#8FC7E8,#6FAFD5) !important;
  border-color:#6FAFD5 !important;
  border-radius:20px !important;
}
.nf-top-card img {
  border-radius:16px;
}
.nf-top-badge {
  background:#FFF0A8 !important;
  color:#23465D !important;
  border:1px solid rgba(35,70,93,.18);
}
.nf-top-card:hover .nf-top-badge,
.nf-top-card.selected .nf-top-badge {
  background:#147FBE !important;
  color:#FFFFFF !important;
  border-color:#147FBE !important;
}
.nf-club-benefits {
  color:#174F72;
  background:linear-gradient(145deg,#EFF8FD,#E3F2FA);
  border:1px solid #BCD8E9;
  box-shadow:0 12px 28px rgba(32,86,122,.10);
}
.nf-club-benefits-heading {
  color:#174F72;
}
.nf-club-benefit {
  border-top-color:rgba(20,127,190,.16);
}
.nf-club-benefit-icon {
  color:#147FBE;
  background:#FFFFFF;
  border-color:#BCD8E9;
}
.nf-club-benefit strong {
  color:#174F72;
}
.nf-club-benefit p {
  color:#5D7180;
}
.nf-club-intro-outlined {
  border:2px solid #72B7E4;
  box-shadow:0 10px 26px rgba(32,86,122,.08);
}
.nf-layered-hero-title {
  position:relative;
  min-height:248px;
  display:grid;
  align-content:center;
  overflow:visible;
}
.nf-layered-hero-title .nf-hero-topline,
.nf-layered-hero-title .nf-hero-bottomline {
  position:relative;
  z-index:2;
  display:block;
}
.nf-layered-hero-title .nf-hero-topline {
  font-size:.88em;
}
.nf-layered-hero-title .nf-hero-bottomline {
  margin-top:82px;
  color:#D88D00;
}
.nf-layered-hero-title .nf-hero-honey-word {
  position:absolute;
  left:-4px;
  top:38px;
  z-index:1;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:clamp(120px,14vw,190px);
  line-height:.72;
  letter-spacing:-.02em;
  color:rgba(114,183,228,.30);
  text-transform:uppercase;
  white-space:nowrap;
  pointer-events:none;
}
.nf-empty {
  background:#F2F3F4 !important;
  border-color:#D8DADD !important;
}
.nf-empty .display,
.nf-empty > div {
  color:#70757A !important;
}
.nf-bundle-headline {
  align-items:flex-start;
  gap:10px;
}
.nf-bundle-headline-main,
.nf-bundle-headline-price {
  display:block;
  font-size:clamp(72px,9vw,132px);
  line-height:.78;
  letter-spacing:-.02em;
}
.nf-bundle-headline-price {
  color:#72B7E4;
}
.nf-bundle-complete-message {
  display:grid;
  grid-template-columns:44px minmax(0,1fr);
  align-items:center;
  gap:11px;
  color:#72B7E4;
  font-size:16px;
  line-height:1.5;
  font-weight:750;
}
.nf-bundle-complete-message b {
  color:#5A9BCB;
  font-size:18px;
}
.nf-bundle-complete-icon {
  width:42px;
  height:42px;
  display:grid;
  place-items:center;
  color:#5A9BCB;
  animation:nfBundleCompletePop .45s cubic-bezier(.22,1,.36,1) both;
}
.nf-bundle-complete-icon svg {
  width:42px;
  height:42px;
  stroke:currentColor;
  stroke-width:3;
  stroke-linecap:round;
  stroke-linejoin:round;
}
@keyframes nfBundleCompletePop {
  from { opacity:0; transform:scale(.72); }
  to { opacity:1; transform:scale(1); }
}
.nf-pick-add {
  background:linear-gradient(145deg,#6FAFD5,#4F91C6) !important;
  color:#FFFFFF !important;
  box-shadow:0 6px 14px rgba(79,145,198,.24) !important;
}
.nf-pick-add:hover {
  background:linear-gradient(145deg,#7BB9DD,#5598CD) !important;
}
.nf-pick-qty-btn {
  background:#F2AA00 !important;
  color:#17120E !important;
}
.nf-text-us-fab {
  top:-84px !important;
  color:#174F72 !important;
  background:linear-gradient(145deg,#FFE45B,#FFC400) !important;
  border-color:#147FBE !important;
  box-shadow:0 10px 26px rgba(20,127,190,.28) !important;
}
.nf-text-us-fab span {
  color:#174F72;
  background:#FFE45B;
  border:1px solid #147FBE;
}
.nf-cart-tray.open .nf-cart-item-name {
  font-size:18px !important;
}
.nf-cart-tray.open .nf-cart-item-name strong {
  font-size:18px !important;
}
.nf-cart-tray.open .nf-cart-item-name small {
  font-size:15px !important;
  line-height:1.45;
}
@media (max-width:700px) {
  .nf-layered-hero-title {
    min-height:210px;
  }
  .nf-layered-hero-title .nf-hero-topline {
    font-size:.92em;
  }
  .nf-layered-hero-title .nf-hero-bottomline {
    margin-top:66px;
  }
  .nf-layered-hero-title .nf-hero-honey-word {
    top:42px;
    font-size:clamp(92px,27vw,128px);
  }
  .nf-bundle-headline-main,
  .nf-bundle-headline-price {
    font-size:56px;
  }
  .nf-bundle-complete-message {
    font-size:15px;
  }
  .nf-text-us-fab {
    top:-76px !important;
  }
  .nf-cart-tray.open .nf-cart-item-name,
  .nf-cart-tray.open .nf-cart-item-name strong {
    font-size:17px !important;
  }
  .nf-cart-tray.open .nf-cart-item-name small {
    font-size:14px !important;
  }
}
@media (prefers-reduced-motion:reduce) {
  .nf-bundle-complete-icon {
    animation:none !important;
  }
}

/* TOP PICKS, TEXT CONTACT, FAQ, AND CROSS-PAGE REVEALS */
.nf-universal-dock-links {
  grid-template-columns:repeat(7,minmax(0,1fr));
}
.nf-text-us-fab {
  position:absolute;
  right:clamp(12px,3vw,34px);
  top:-70px;
  width:58px;
  height:58px;
  min-height:58px !important;
  padding:0 !important;
  display:grid !important;
  place-items:center;
  border-radius:50% !important;
  color:#FFFFFF !important;
  background:linear-gradient(145deg,#249FE8,#0E6FA8) !important;
  border:2px solid #FFFFFF !important;
  box-shadow:0 10px 26px rgba(14,111,168,.34) !important;
  text-decoration:none;
}
.nf-text-us-fab svg {
  width:25px;
  height:25px;
  stroke:currentColor;
  stroke-width:1.9;
  stroke-linecap:round;
  stroke-linejoin:round;
}
.nf-text-us-fab span {
  position:absolute;
  bottom:-22px;
  padding:3px 7px;
  border-radius:999px;
  color:#FFFFFF;
  background:#0E6FA8;
  font-size:10px;
  font-weight:850;
  white-space:nowrap;
}
.nf-help-faq {
  margin-top:20px;
  padding:28px;
  border:1px solid #DCEAF3;
  border-radius:24px;
  background:linear-gradient(145deg,#FFFFFF,#F7FBFE);
  box-shadow:0 12px 30px rgba(32,86,122,.08);
}
.nf-help-faq h2 {
  margin:7px 0 18px;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:42px;
  line-height:.95;
}
.nf-help-faq-list {
  display:grid;
  gap:10px;
}
.nf-help-faq-item {
  overflow:hidden;
  border:1px solid #D6E7F1;
  border-radius:15px;
  background:#FFFFFF;
}
.nf-help-faq-item summary {
  position:relative;
  padding:17px 48px 17px 17px;
  color:#174F72;
  font-size:17px;
  line-height:1.45;
  font-weight:850;
  cursor:pointer;
  list-style:none;
}
.nf-help-faq-item summary::-webkit-details-marker {
  display:none;
}
.nf-help-faq-item summary::after {
  content:"+";
  position:absolute;
  right:17px;
  top:50%;
  transform:translateY(-50%);
  color:#147FBE;
  font-size:25px;
  font-weight:700;
}
.nf-help-faq-item[open] summary::after {
  content:"−";
}
.nf-help-faq-item p {
  margin:0;
  padding:0 17px 18px;
  color:#5D5148;
  font-size:16px;
  line-height:1.7;
}
.nf-animations-ready .nf-club-intro.nf-reveal,
.nf-animations-ready .nf-club-benefits.nf-reveal,
.nf-animations-ready .nf-club-section-title.nf-reveal,
.nf-animations-ready .nf-club-preferences.nf-reveal,
.nf-animations-ready .nf-difference-section.nf-reveal,
.nf-animations-ready .nf-story-gallery.nf-reveal,
.nf-animations-ready .nf-find-markets.nf-reveal,
.nf-animations-ready .nf-find-contact.nf-reveal,
.nf-animations-ready .nf-help-hero.nf-reveal,
.nf-animations-ready .nf-help-option.nf-reveal,
.nf-animations-ready .nf-help-form.nf-reveal,
.nf-animations-ready .nf-help-contact.nf-reveal,
.nf-animations-ready .nf-help-faq.nf-reveal,
.nf-animations-ready .pol > *.nf-reveal {
  transform:translate3d(0,20px,0);
}
.nf-animations-ready .nf-club-intro.nf-reveal-visible,
.nf-animations-ready .nf-club-benefits.nf-reveal-visible,
.nf-animations-ready .nf-club-section-title.nf-reveal-visible,
.nf-animations-ready .nf-club-preferences.nf-reveal-visible,
.nf-animations-ready .nf-difference-section.nf-reveal-visible,
.nf-animations-ready .nf-story-gallery.nf-reveal-visible,
.nf-animations-ready .nf-find-markets.nf-reveal-visible,
.nf-animations-ready .nf-find-contact.nf-reveal-visible,
.nf-animations-ready .nf-help-hero.nf-reveal-visible,
.nf-animations-ready .nf-help-option.nf-reveal-visible,
.nf-animations-ready .nf-help-form.nf-reveal-visible,
.nf-animations-ready .nf-help-contact.nf-reveal-visible,
.nf-animations-ready .nf-help-faq.nf-reveal-visible,
.nf-animations-ready .pol > *.nf-reveal-visible {
  transform:translate3d(0,0,0);
}
@media (max-width:900px) {
  .nf-universal-dock-links {
    grid-template-columns:repeat(7,minmax(118px,1fr));
    overflow-x:auto;
    justify-content:start;
    scrollbar-width:none;
  }
  .nf-universal-dock-links::-webkit-scrollbar {
    display:none;
  }
}
@media (max-width:700px) {
  .nf-text-us-fab {
    right:10px;
    top:-62px;
    width:52px;
    height:52px;
    min-height:52px !important;
  }
  .nf-help-faq {
    padding:22px 18px;
  }
  .nf-help-faq h2 {
    font-size:36px;
  }
  .nf-help-faq-item summary {
    font-size:16px;
  }
  .nf-help-faq-item p {
    font-size:15.5px;
  }
}

/* SMOOTH UNIVERSAL DOCK, HOME SEARCH, AND ORDER HELP READABILITY */
.nf-universal-dock {
  animation:none !important;
  transition:none !important;
  transform:none;
  opacity:1;
}
.nf-universal-dock.entering {
  opacity:0;
  transform:translate3d(0,22px,0);
}
.nf-universal-dock.settled {
  opacity:1;
  transform:translate3d(0,0,0);
}
.nf-universal-dock.home-dock.entering {
  transition:opacity .85s ease,transform .85s cubic-bezier(.22,1,.36,1) !important;
}
.nf-universal-dock.home-dock.settled {
  transition:none !important;
}
.nf-universal-dock button,
.nf-universal-dock a {
  transition:background .15s ease,border-color .15s ease,color .15s ease;
}
.nf-universal-dock button.selected {
  background:#0E6FA8;
  border-color:#D5F0FF;
  color:#FFFFFF;
  box-shadow:inset 0 0 0 1px rgba(255,255,255,.18);
}
.nf-home-dock-links {
  width:min(900px,100%);
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:8px;
}
.nf-site-search {
  width:min(760px,100%);
  display:grid;
  gap:6px;
}
.nf-site-search > label {
  color:#FFFFFF;
  font-size:11px;
  font-weight:850;
  letter-spacing:.08em;
  text-align:center;
  text-transform:uppercase;
}
.nf-site-search-row {
  display:grid;
  grid-template-columns:minmax(0,1fr) auto;
  gap:8px;
}
.nf-site-search-row input {
  min-height:43px;
  padding:10px 14px;
  border:1px solid rgba(255,255,255,.52);
  border-radius:999px;
  background:#FFFFFF;
  color:#17120E;
  font-size:15px;
  box-shadow:none;
}
.nf-site-search-row button {
  min-width:92px;
  background:#0E6FA8;
  border-color:#D5F0FF;
}
.nf-site-search-help {
  padding:8px 12px;
  border-radius:12px;
  background:rgba(15,80,118,.72);
  color:#FFFFFF;
  font-size:13px;
  line-height:1.45;
  text-align:center;
}
.nf-help-page {
  padding-top:34px !important;
}
.nf-help-hero .display {
  font-size:48px !important;
}
.nf-help-hero p {
  font-size:18px !important;
  line-height:1.75 !important;
}
.nf-help-option > div:first-child {
  font-size:20px !important;
}
.nf-help-option > div:last-child {
  font-size:16px !important;
  line-height:1.65 !important;
}
.nf-help-form h2 {
  font-size:44px;
}
.nf-help-form,
.nf-help-form input,
.nf-help-form textarea,
.nf-help-form button {
  font-size:16px;
}
.nf-help-contact {
  margin-top:20px;
  padding:28px;
  border:1px solid #DCEAF3;
  border-radius:24px;
  background:#FFFFFF;
  box-shadow:0 12px 30px rgba(32,86,122,.08);
}
.nf-help-contact h2 {
  margin:7px 0 10px;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:42px;
  line-height:.95;
}
.nf-help-contact > p {
  margin:0 0 18px;
  color:#5D5148;
  font-size:16px;
  line-height:1.7;
}
.nf-help-contact-grid {
  display:grid;
  grid-template-columns:1fr 1fr;
  gap:12px;
}
.nf-help-contact-grid a {
  padding:18px;
  border-radius:16px;
  background:linear-gradient(145deg,#249FE8,#147FBE);
  color:#FFFFFF;
  text-decoration:none;
  box-shadow:0 10px 22px rgba(20,127,190,.18);
}
.nf-help-contact-grid span {
  display:block;
  color:rgba(255,255,255,.76);
  font-size:12px;
  font-weight:850;
  letter-spacing:.09em;
  text-transform:uppercase;
}
.nf-help-contact-grid strong {
  display:block;
  margin-top:5px;
  font-size:18px;
}
@media (max-width:700px) {
  .nf-home-dock-links {
    grid-template-columns:repeat(2,minmax(0,1fr));
  }
  .nf-site-search-row {
    grid-template-columns:1fr;
  }
  .nf-site-search-row button {
    width:100%;
  }
  .nf-help-hero .display {
    font-size:40px !important;
  }
  .nf-help-hero p {
    font-size:17px !important;
  }
  .nf-help-option > div:first-child {
    font-size:19px !important;
  }
  .nf-help-option > div:last-child {
    font-size:15.5px !important;
  }
  .nf-help-contact {
    padding:22px 18px;
  }
  .nf-help-contact-grid {
    grid-template-columns:1fr;
  }
}
@media (prefers-reduced-motion:reduce) {
  .nf-universal-dock.entering,
  .nf-universal-dock.settled {
    opacity:1 !important;
    transform:none !important;
    transition:none !important;
  }
}

/* UNIVERSAL BLUE NAVIGATION, THREE-IMAGE STORY, AND FIND PAGE */
.nf-universal-dock {
  position:fixed;
  left:0;
  right:0;
  bottom:0;
  z-index:115;
  padding:10px 14px calc(10px + env(safe-area-inset-bottom));
  background:#24A0ED;
  border-top:1px solid rgba(255,255,255,.48);
  box-shadow:0 -10px 30px rgba(18,89,132,.28);
  animation:nfUniversalDockIn .7s cubic-bezier(.22,1,.36,1) both;
}
@keyframes nfUniversalDockIn {
  from { opacity:0; transform:translate3d(0,30px,0); }
  to { opacity:1; transform:translate3d(0,0,0); }
}
.nf-universal-dock-inner {
  width:min(1180px,100%);
  margin:0 auto;
  display:grid;
  justify-items:center;
  gap:8px;
}
.nf-universal-dock-links {
  width:min(980px,100%);
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:8px;
}
.nf-universal-dock button,
.nf-universal-dock a {
  min-height:39px;
  padding:8px 12px;
  border:1px solid rgba(255,255,255,.45);
  border-radius:999px;
  background:rgba(255,255,255,.12);
  color:#FFFFFF;
  font:inherit;
  font-size:12px;
  font-weight:800;
  text-align:center;
  text-decoration:none;
  cursor:pointer;
}
.nf-universal-dock button:hover,
.nf-universal-dock a:hover {
  background:rgba(255,255,255,.2);
}
.nf-universal-socials {
  display:flex;
  align-items:center;
  justify-content:center;
  gap:9px;
  color:#FFFFFF;
}
.nf-universal-socials > span {
  font-size:11px;
  font-weight:850;
  letter-spacing:.08em;
  text-transform:uppercase;
}
.nf-universal-socials a {
  width:36px;
  height:36px;
  min-height:36px;
  padding:0;
  display:grid;
  place-items:center;
  border-radius:50%;
  background:#FFF4CE;
  color:#23465D;
  border-color:#FFF4CE;
}
.nf-universal-socials svg {
  width:18px;
  height:18px;
  stroke:currentColor;
  stroke-width:2;
}
.nf-story-gallery-three {
  min-height:700px;
}
.nf-story-photo-founders {
  position:absolute;
  left:0;
  top:0;
  width:82%;
  height:420px;
  z-index:1;
}
.nf-story-gallery-three .nf-story-photo-primary {
  left:auto;
  right:0;
  top:365px;
  width:63%;
  height:275px;
  z-index:3;
  border:7px solid #FFFFFF;
}
.nf-story-gallery-three .nf-story-photo-secondary {
  left:0;
  right:auto;
  bottom:0;
  width:54%;
  height:245px;
  z-index:2;
  border:7px solid #FFFFFF;
}
.nf-find-markets,
.nf-find-contact {
  margin-top:24px;
  padding:28px;
  border:1px solid #DCEAF3;
  border-radius:24px;
  background:#FFFFFF;
  box-shadow:0 12px 30px rgba(32,86,122,.08);
}
.nf-find-markets h2,
.nf-find-contact h2 {
  margin:7px 0 18px;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:40px;
  line-height:.95;
}
.nf-find-market-list {
  display:grid;
  gap:10px;
}
.nf-find-market-card {
  display:flex;
  justify-content:space-between;
  align-items:center;
  gap:18px;
  padding:16px 17px;
  border:1px solid #DCEAF3;
  border-radius:16px;
  background:#F7FBFE;
}
.nf-find-market-card strong {
  display:block;
  color:#147FBE;
  font-size:17px;
}
.nf-find-market-card span {
  display:block;
  margin-top:4px;
  color:#5D5148;
  font-size:14px;
  line-height:1.5;
}
.nf-find-market-card time {
  flex:0 0 auto;
  color:#17120E;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:23px;
}
.nf-find-empty {
  padding:18px;
  border-radius:15px;
  background:#F7FBFE;
  color:#5D5148;
  font-size:15px;
  line-height:1.6;
}
.nf-find-contact-grid {
  display:grid;
  grid-template-columns:1fr 1fr;
  gap:12px;
}
.nf-find-contact-grid a {
  padding:18px;
  border-radius:16px;
  background:linear-gradient(145deg,#249FE8,#147FBE);
  color:#FFFFFF;
  text-decoration:none;
  box-shadow:0 10px 22px rgba(20,127,190,.18);
}
.nf-find-contact-grid span {
  display:block;
  color:rgba(255,255,255,.76);
  font-size:11px;
  font-weight:850;
  letter-spacing:.09em;
  text-transform:uppercase;
}
.nf-find-contact-grid strong {
  display:block;
  margin-top:5px;
  font-size:17px;
}
.nf-find-reveal {
  animation:nfUniversalDockIn .75s cubic-bezier(.22,1,.36,1) both;
}
@media (max-width:700px) {
  .nf-universal-dock {
    padding-left:8px;
    padding-right:8px;
  }
  .nf-universal-dock-links {
    grid-template-columns:repeat(4,minmax(112px,1fr));
    overflow-x:auto;
    justify-content:start;
    scrollbar-width:none;
    padding-bottom:2px;
  }
  .nf-universal-dock-links::-webkit-scrollbar { display:none; }
  .nf-universal-dock button,
  .nf-universal-dock a {
    font-size:11px;
    padding:8px 9px;
  }
  .nf-story-gallery-three {
    min-height:560px;
  }
  .nf-story-photo-founders {
    width:90%;
    height:330px;
  }
  .nf-story-gallery-three .nf-story-photo-primary {
    top:285px;
    width:68%;
    height:225px;
  }
  .nf-story-gallery-three .nf-story-photo-secondary {
    width:58%;
    height:195px;
  }
  .nf-find-markets,
  .nf-find-contact {
    padding:22px 18px;
  }
  .nf-find-market-card {
    align-items:flex-start;
  }
  .nf-find-contact-grid {
    grid-template-columns:1fr;
  }
}

/* BRAND, CART, AND DIFFERENCE PAGE REFINEMENT */
.nf-modern-brand > img {
  background:url("/logo.png") center/contain no-repeat;
}
.nf-brand-wordmark {
  color:#FFFFFF;
}
.nf-brand-wordmark > span {
  color:#FFD21F;
}
.nf-nav-tagline {
  color:#72B7E4;
}
.nf-cart-badge.empty {
  background:#D62828 !important;
  color:#FFFFFF !important;
  border-color:#FFFFFF !important;
  opacity:1 !important;
}

.nf-cart-delivery-warning {
  display:flex;
  align-items:flex-start;
  justify-content:space-between;
  gap:14px;
  margin:0 0 14px;
  padding:13px 14px;
  border:2px solid rgba(255,255,255,.72);
  border-radius:14px;
  background:#D62828;
  color:#FFFFFF;
  box-shadow:0 8px 22px rgba(74,0,0,.25);
}

.nf-cart-delivery-warning-copy {
  min-width:0;
  font-size:14px;
  line-height:1.5;
  font-weight:750;
}

.nf-cart-delivery-warning-copy strong {
  font-family:inherit !important;
  font-size:inherit !important;
  line-height:inherit !important;
  letter-spacing:0 !important;
  text-shadow:none !important;
}

.nf-cart-delivery-warning-note {
  margin-top:4px;
  font-size:12px;
  font-weight:650;
  color:rgba(255,255,255,.9);
}

.nf-cart-delivery-warning button {
  flex:0 0 auto;
  min-height:38px;
  padding:8px 12px;
  border:1px solid rgba(255,255,255,.75);
  border-radius:10px;
  background:#FFFFFF;
  color:#9D1717;
  font:inherit;
  font-size:12.5px;
  font-weight:900;
  cursor:pointer;
}

.nf-cart-tray.open {
  top:0;
  height:100dvh;
  display:flex;
  align-items:stretch;
  background:linear-gradient(180deg,#249FE8 0%,#147FBE 100%);
  overflow:hidden;
}
.nf-cart-tray.open .nf-cart-tray-inner {
  width:100%;
  max-width:none;
  height:100%;
  padding:calc(18px + env(safe-area-inset-top)) clamp(18px,4vw,54px)
    calc(20px + env(safe-area-inset-bottom));
  display:flex;
  flex-direction:column;
}
.nf-cart-tray.open .nf-cart-tray-toggle {
  flex:0 0 auto;
  min-height:54px;
  padding:0 0 14px;
  font-size:16px;
  border-bottom:1px solid rgba(255,255,255,.32);
}
.nf-cart-tray.open .nf-cart-items {
  flex:1;
  max-height:none;
  overflow-y:auto;
  margin:18px 0;
  padding:8px;
  background:rgba(255,255,255,.11);
}
.nf-cart-tray.open .nf-cart-item {
  grid-template-columns:12px minmax(0,1fr) 42px 34px 42px;
  gap:12px;
  padding:14px 13px;
}
.nf-cart-tray.open .nf-cart-item-name {
  font-size:16px;
  line-height:1.35;
}
.nf-cart-tray.open .nf-cart-item-name small {
  font-size:13px;
}
.nf-cart-tray.open .nf-cart-item button {
  width:42px;
  height:42px;
  font-size:23px;
}
.nf-cart-tray.open .nf-cart-item-qty {
  font-size:17px;
}
.nf-cart-tray.open .nf-cart-savings {
  font-size:14px;
  padding:12px 13px;
}
.nf-cart-tray.open .nf-cart-summary {
  flex:0 0 auto;
  padding-top:16px;
  border-top:1px solid rgba(255,255,255,.32);
}
.nf-cart-tray.open .nf-cart-totals {
  font-size:20px;
  line-height:1.55;
  font-weight:800;
}
.nf-cart-tray.open .nf-cart-totals span {
  margin-top:12px;
  font-size:16px;
  font-weight:950;
  letter-spacing:.12em;
}
.nf-cart-tray.open .nf-cart-totals strong {
  font-size:58px;
  font-weight:950;
  letter-spacing:.015em;
  text-shadow:0 2px 0 rgba(0,0,0,.12);
}
.nf-cart-tray .nf-guided-order-button {
  background:linear-gradient(145deg,#FFE545,#FFC400) !important;
  border-color:#E3A900 !important;
  color:#17120E !important;
  font-weight:900;
  box-shadow:0 8px 22px rgba(84,57,0,.24),inset 0 1px 0 rgba(255,255,255,.7) !important;
}
.nf-cart-tray .nf-guided-order-button:hover {
  background:linear-gradient(145deg,#FFF16B,#FFD21F) !important;
}
.nf-about-anchor {
  scroll-margin-top:94px;
}
.nf-difference-page {
  padding-bottom:170px;
}
.nf-difference-main {
  padding-top:44px;
  padding-bottom:80px;
}
.nf-difference-hero {
  display:grid;
  grid-template-columns:minmax(280px,.8fr) minmax(0,1.2fr);
  align-items:center;
  gap:46px;
}
.nf-difference-section {
  display:grid;
  grid-template-columns:86px minmax(0,1fr);
  gap:26px;
  max-width:900px;
  margin:28px auto 0;
  padding:34px;
  border:1px solid #E8E0D7;
  border-radius:24px;
  background:linear-gradient(145deg,#FFFFFF,#FBF7F1);
  box-shadow:0 12px 30px rgba(45,31,20,.08);
}
.nf-difference-number {
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:58px;
  line-height:.9;
  color:#72B7E4;
}
.nf-difference-section h3 {
  margin:7px 0 12px;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:38px;
  line-height:1;
  color:#17120E;
}
.nf-difference-section p {
  margin:0 0 10px;
  color:#5D5148;
  font-size:15px;
  line-height:1.75;
}
.nf-difference-final {
  border-color:#E2A000;
  background:linear-gradient(145deg,#FFFDF5,#FFF7D9);
}
.nf-difference-dock {
  position:fixed;
  left:0;
  right:0;
  bottom:0;
  z-index:120;
  padding:10px 14px calc(10px + env(safe-area-inset-bottom));
  background:#24A0ED;
  border-top:1px solid rgba(255,255,255,.48);
  box-shadow:0 -10px 30px rgba(18,89,132,.28);
  animation:nfDifferenceDockIn .7s cubic-bezier(.22,1,.36,1) both;
}
@keyframes nfDifferenceDockIn {
  from { opacity:0; transform:translate3d(0,30px,0); }
  to { opacity:1; transform:translate3d(0,0,0); }
}
.nf-difference-dock-inner {
  width:min(1180px,100%);
  margin:0 auto;
  display:grid;
  gap:8px;
}
.nf-difference-tabs,
.nf-difference-actions {
  display:flex;
  align-items:center;
  gap:7px;
  overflow-x:auto;
  scrollbar-width:none;
}
.nf-difference-tabs::-webkit-scrollbar,
.nf-difference-actions::-webkit-scrollbar {
  display:none;
}
.nf-difference-dock button,
.nf-difference-dock a {
  flex:0 0 auto;
  min-height:38px;
  padding:8px 12px;
  border:1px solid rgba(255,255,255,.45);
  border-radius:999px;
  background:rgba(255,255,255,.12);
  color:#FFFFFF;
  font:inherit;
  font-size:12px;
  font-weight:800;
  text-decoration:none;
  cursor:pointer;
}
.nf-difference-actions {
  justify-content:flex-end;
}
.nf-difference-actions a {
  background:#FFF4CE;
  color:#23465D;
  border-color:#FFF4CE;
}
@media (max-width:700px) {
  .nf-cart-tray.open .nf-cart-tray-inner {
    padding-left:14px;
    padding-right:14px;
  }
  .nf-cart-tray.open .nf-cart-summary {
    display:grid;
    grid-template-columns:1fr;
    gap:12px;
  }
  .nf-cart-tray.open .nf-cart-summary > .btn {
    width:100%;
    max-width:none;
    min-height:54px;
    font-size:16px;
  }
  .nf-cart-tray.open .nf-cart-totals {
    font-size:16px;
  }
  .nf-cart-tray.open .nf-cart-totals strong {
    font-size:44px;
  }
  .nf-difference-main {
    padding-top:26px;
  }
  .nf-difference-hero {
    grid-template-columns:1fr;
    gap:25px;
  }
  .nf-difference-section {
    grid-template-columns:58px minmax(0,1fr);
    gap:14px;
    padding:24px 18px;
  }
  .nf-difference-number {
    font-size:42px;
  }
  .nf-difference-section h3 {
    font-size:31px;
  }
  .nf-difference-dock {
    padding-left:8px;
    padding-right:8px;
  }
  .nf-difference-actions {
    justify-content:flex-start;
  }
}

/* REFINED PROFESSIONAL SCROLL REVEALS */
.nf-animations-ready .nf-reveal {
  opacity:0;
  transform:translate3d(0,14px,0);
  transition:
    opacity .7s cubic-bezier(.22,1,.36,1) var(--nf-reveal-delay,0ms),
    transform .7s cubic-bezier(.22,1,.36,1) var(--nf-reveal-delay,0ms);
}
.nf-animations-ready .nf-reveal.nf-reveal-visible {
  opacity:1;
  transform:translate3d(0,0,0);
}

.nf-animations-ready .nf-modern-hero-grid.nf-reveal {
  opacity:0;
  transform:translate3d(0,8px,0);
  transition:
    opacity 2.8s ease .15s,
    transform 2.8s cubic-bezier(.22,1,.36,1) .15s;
}
.nf-animations-ready .nf-modern-hero-grid.nf-reveal.nf-reveal-visible {
  opacity:1;
  transform:translate3d(0,0,0);
}

.nf-animations-ready .nf-bundle-promo-card.nf-reveal {
  opacity:0;
  transform:translate3d(0,90px,0);
  transition:
    opacity 2.4s ease,
    transform 3s cubic-bezier(.16,1,.3,1);
}
.nf-animations-ready .nf-drizzle-promo-card.nf-reveal {
  opacity:0;
  transform:translate3d(0,90px,0);
  transition:
    opacity 2.4s ease,
    transform 3s cubic-bezier(.16,1,.3,1);
}
.nf-animations-ready .nf-bundle-promo-card.nf-reveal.nf-reveal-visible,
.nf-animations-ready .nf-drizzle-promo-card.nf-reveal.nf-reveal-visible {
  opacity:1;
  transform:translate3d(0,0,0);
}

.nf-animations-ready .nf-about-image.nf-reveal,
.nf-animations-ready .nf-top-card.nf-reveal,
.nf-animations-ready .nf-pick-card.nf-reveal {
  transform:translate3d(0,16px,0) scale(.99);
}
.nf-animations-ready .nf-about-image.nf-reveal.nf-reveal-visible,
.nf-animations-ready .nf-top-card.nf-reveal.nf-reveal-visible,
.nf-animations-ready .nf-pick-card.nf-reveal.nf-reveal-visible {
  transform:translate3d(0,0,0) scale(1);
}

@media (max-width:700px) {
  .nf-animations-ready .nf-bundle-promo-card.nf-reveal,
  .nf-animations-ready .nf-drizzle-promo-card.nf-reveal {
    transform:translate3d(0,52px,0);
  }
}

@media (prefers-reduced-motion:reduce) {
  .nf-animations-ready .nf-reveal,
  .nf-animations-ready .nf-reveal.nf-reveal-visible {
    opacity:1 !important;
    transform:none !important;
    transition:none !important;
  }
}

@media (prefers-reduced-motion:reduce) { .nf * { transition:none !important; } }
/* FINAL LIVE-PUBLISH VISUAL OVERRIDES */
.nf-top-card,
.nf-top-card:hover {
  background:#F7C41C !important;
  background-image:linear-gradient(145deg,#FFE27A,#F7C41C) !important;
  border-color:#D9A500 !important;
  color:#17120E !important;
}
.nf-top-card .nf-top-name,
.nf-top-card .nf-top-price,
.nf-top-card:hover .nf-top-name,
.nf-top-card:hover .nf-top-price {
  color:#17120E !important;
}
.nf-top-card:hover {
  transform:translateY(-4px) !important;
  box-shadow:0 15px 30px rgba(189,126,0,.18) !important;
}
.nf-top-card.selected,
.nf-top-card.selected:hover {
  background:#9CCBE6 !important;
  background-image:linear-gradient(145deg,#B7DCF0,#8FC2DF) !important;
  border-color:#6FAFD5 !important;
  color:#173C52 !important;
  box-shadow:0 0 0 3px rgba(79,145,198,.18),0 16px 32px rgba(79,145,198,.18) !important;
}
.nf-top-card.selected .nf-top-name,
.nf-top-card.selected .nf-top-price,
.nf-top-card.selected:hover .nf-top-name,
.nf-top-card.selected:hover .nf-top-price {
  color:#173C52 !important;
}
.nf-top-card .nf-top-badge,
.nf-top-card:hover .nf-top-badge {
  background:#173C52 !important;
  color:#FFF4B8 !important;
  border-color:#173C52 !important;
}
.nf-top-card.selected .nf-top-badge,
.nf-top-card.selected:hover .nf-top-badge {
  background:#FFF0A8 !important;
  color:#173C52 !important;
  border-color:#D5A600 !important;
}

.nf-layered-hero-title {
  display:grid !important;
  grid-template-rows:auto auto auto !important;
  row-gap:18px !important;
  min-height:auto !important;
  overflow:visible !important;
}
.nf-layered-hero-title .nf-hero-topline {
  position:relative !important;
  z-index:3 !important;
  margin:0 !important;
  transform:none !important;
  line-height:.86 !important;
}
.nf-layered-hero-title .nf-hero-honey-word {
  position:relative !important;
  left:auto !important;
  top:auto !important;
  z-index:1 !important;
  display:block !important;
  width:100% !important;
  margin:0 !important;
  color:rgba(82,146,188,.48) !important;
  font-size:clamp(126px,15.2vw,214px) !important;
  line-height:.72 !important;
  letter-spacing:-.035em !important;
  transform:scaleX(1.16) !important;
  transform-origin:left center !important;
  white-space:nowrap !important;
}
.nf-layered-hero-title .nf-hero-bottomline {
  position:relative !important;
  z-index:3 !important;
  margin:0 !important;
  line-height:.88 !important;
}

@media (max-width:700px) {
  .nf-layered-hero-title {
    row-gap:14px !important;
  }
  .nf-layered-hero-title .nf-hero-honey-word {
    font-size:clamp(92px,27vw,128px) !important;
    transform:scaleX(1.09) !important;
  }
  .nf-layered-hero-title .nf-hero-topline,
  .nf-layered-hero-title .nf-hero-bottomline {
    line-height:.94 !important;
  }
}

/* PARTNER PAGE ROUTING AND COMPACT SHARED UNIVERSAL DOCK */
.nf-universal-dock {
  padding:7px 10px calc(7px + env(safe-area-inset-bottom));
}
.nf-universal-dock-inner {
  gap:6px;
}
.nf-universal-dock .nf-site-search {
  order:2;
  width:min(720px,100%);
  gap:4px;
}
.nf-universal-dock .nf-site-search > label {
  font-size:10px;
}
.nf-universal-dock .nf-site-search-row input {
  min-height:38px;
  padding:8px 12px;
  font-size:14px;
}
.nf-universal-dock .nf-site-search-row button {
  min-height:38px;
  padding:7px 14px;
}
.nf-universal-dock .nf-universal-dock-links,
.nf-universal-dock .nf-home-dock-links {
  order:1;
  width:min(1080px,100%);
  display:flex;
  grid-template-columns:none;
  align-items:center;
  justify-content:center;
  gap:7px;
  overflow-x:auto;
  scrollbar-width:none;
  padding-bottom:1px;
}
.nf-universal-dock .nf-universal-dock-links::-webkit-scrollbar,
.nf-universal-dock .nf-home-dock-links::-webkit-scrollbar {
  display:none;
}
.nf-universal-dock .nf-universal-dock-links > button,
.nf-universal-dock .nf-universal-dock-links > a,
.nf-universal-dock .nf-home-dock-links > button,
.nf-universal-dock .nf-home-dock-links > a {
  flex:0 0 auto;
  width:auto;
  min-height:36px;
  padding:7px 11px;
  font-size:11.5px;
  white-space:nowrap;
}
.nf-universal-dock .nf-dock-social {
  width:36px !important;
  min-width:36px;
  height:36px;
  min-height:36px !important;
  padding:0 !important;
  display:grid;
  place-items:center;
  border-radius:50%;
}
.nf-universal-dock .nf-dock-social svg {
  width:18px;
  height:18px;
  stroke:currentColor;
  stroke-width:1.8;
}
@media (max-width:700px) {
  .nf-universal-dock {
    padding:5px 7px calc(5px + env(safe-area-inset-bottom));
  }
  .nf-universal-dock-inner { gap:4px; }
  .nf-universal-dock .nf-site-search > label { display:none; }
  .nf-universal-dock .nf-site-search-row input {
    min-height:36px;
    padding:7px 10px;
    font-size:13px;
  }
  .nf-universal-dock .nf-site-search-row button {
    min-height:36px;
    padding:6px 11px;
    font-size:11px;
  }
  .nf-universal-dock .nf-universal-dock-links,
  .nf-universal-dock .nf-home-dock-links {
    justify-content:flex-start;
  }
  .nf-universal-dock .nf-universal-dock-links > button,
  .nf-universal-dock .nf-universal-dock-links > a,
  .nf-universal-dock .nf-home-dock-links > button,
  .nf-universal-dock .nf-home-dock-links > a {
    min-height:33px;
    padding:6px 9px;
    font-size:10.5px;
  }
  .nf-universal-dock .nf-dock-social {
    width:33px !important;
    min-width:33px;
    height:33px;
    min-height:33px !important;
  }
}




/* 2026 MOBILE FOUNDATION, FIXED DOCK, AND EXPANDABLE SEARCH */
html,
body,
#root {
  min-height:100%;
  width:100%;
  max-width:100%;
}

html {
  -webkit-text-size-adjust:100%;
  text-size-adjust:100%;
}

body {
  position:relative;
  min-width:0;
}

.nf,
.nf * {
  box-sizing:border-box;
}

.nf {
  min-width:0;
  min-height:100dvh;
}

.nf input,
.nf select,
.nf textarea {
  max-width:100%;
  font-size:16px;
}

.nf-loading-brand {
  font-family:'Bebas Neue',Impact,sans-serif;
  color:#17120E;
  font-size:clamp(38px,8vw,58px);
  line-height:1;
  letter-spacing:.02em;
}

.nf-loading-tagline {
  margin-top:7px;
  color:#4F7790;
  font-size:16px;
  font-weight:750;
  letter-spacing:.025em;
}

.nf-universal-dock {
  bottom:-1px !important;
  width:100%;
  max-width:100vw;
  transform:translateZ(0);
}

.nf-universal-dock-inner {
  min-width:0;
}

.nf-universal-dock .nf-universal-dock-links.search-open {
  display:none;
}

.nf-universal-dock .nf-site-search.closed {
  order:2;
  width:auto;
}

.nf-site-search-toggle {
  min-width:46px;
  min-height:46px;
  display:flex;
  align-items:center;
  justify-content:center;
  gap:8px;
  border:1px solid rgba(255,255,255,.62);
  border-radius:999px;
  background:rgba(13,79,119,.28);
  color:#FFFFFF;
  font:inherit;
  font-size:16px !important;
  font-weight:800;
  cursor:pointer;
}

.nf-site-search-toggle svg {
  width:22px;
  height:22px;
  stroke:currentColor;
  stroke-width:2;
  stroke-linecap:round;
}

.nf-universal-dock .nf-site-search.open {
  order:1;
  width:min(760px,100%);
}

.nf-universal-dock .nf-site-search.open > label {
  display:block;
  color:#FFFFFF;
  font-size:16px;
  font-weight:800;
  text-align:center;
}

.nf-universal-dock .nf-site-search-row {
  grid-template-columns:minmax(0,1fr) auto auto;
  align-items:center;
}

.nf-universal-dock .nf-site-search-row input,
.nf-universal-dock .nf-site-search-submit {
  min-height:46px;
  font-size:16px !important;
}

.nf-site-search-close {
  width:40px;
  min-width:40px;
  height:40px;
  min-height:40px !important;
  padding:0 !important;
  display:grid;
  place-items:center;
  align-self:center;
  border:2px solid rgba(255,255,255,.95) !important;
  border-radius:50% !important;
  background:#C82727 !important;
  color:#FFFFFF !important;
  box-shadow:0 4px 12px rgba(82,12,12,.28);
  cursor:pointer;
}

.nf-site-search-close svg {
  width:21px;
  height:21px;
  stroke:currentColor;
  stroke-width:2.6;
  stroke-linecap:round;
}

.nf-universal-dock button,
.nf-universal-dock a {
  font-size:16px !important;
}

@media (max-width:700px) {
  .nf-universal-dock {
    padding:9px 10px calc(15px + env(safe-area-inset-bottom)) !important;
  }

  .nf-universal-dock-inner {
    gap:9px !important;
    padding-bottom:2px;
  }

  .nf-universal-dock .nf-universal-dock-links,
  .nf-universal-dock .nf-home-dock-links {
    width:100%;
    display:grid;
    grid-template-columns:
      minmax(0,1fr)
      minmax(0,1fr)
      minmax(0,1fr)
      minmax(145px,1.45fr);
    grid-template-rows:repeat(2,auto);
    align-items:stretch;
    justify-content:stretch;
    gap:8px;
    overflow:visible !important;
    padding:0 !important;
  }

  .nf-universal-dock .nf-universal-dock-links > button,
  .nf-universal-dock .nf-universal-dock-links > a,
  .nf-universal-dock .nf-home-dock-links > button,
  .nf-universal-dock .nf-home-dock-links > a {
    width:100%;
    min-width:0;
    min-height:47px;
    padding:7px 4px;
    display:flex;
    align-items:center;
    justify-content:center;
    text-align:center;
    white-space:normal;
    overflow-wrap:anywhere;
    font-size:15px !important;
    line-height:1.15;
  }

  .nf-universal-dock .nf-dock-social {
    width:100% !important;
    min-width:0;
    height:44px;
    min-height:44px !important;
    border-radius:999px;
  }

  .nf-universal-dock .nf-near-me-button {
    grid-column:auto;
    min-height:47px;
    white-space:nowrap !important;
    overflow-wrap:normal !important;
    font-size:14px !important;
    letter-spacing:-.02em;
  }

  .nf-universal-dock .nf-site-search.closed {
    width:100%;
  }

  .nf-site-search-toggle {
    width:100%;
    min-height:46px;
  }

  .nf-universal-dock .nf-site-search-row {
    grid-template-columns:minmax(0,1fr) auto;
  }

  .nf-universal-dock .nf-site-search-submit {
    width:auto;
    min-width:82px;
  }

  .nf-site-search-close {
    grid-column:auto;
    justify-self:center;
    margin:4px 0 2px;
  }

  .nf-universal-dock .nf-site-search-help {
    font-size:15px;
    line-height:1.4;
  }
}


/* EXACT TWO-ROW MOBILE UNIVERSAL NAVIGATION */
.nf-universal-dock-links {
  display:grid;
  gap:8px;
}

.nf-dock-row {
  width:100%;
  display:flex;
  align-items:stretch;
  justify-content:center;
  gap:7px;
}

.nf-dock-row > button,
.nf-dock-row > a {
  display:flex;
  align-items:center;
  justify-content:center;
  text-align:center;
}

.nf-dock-row-primary > button {
  flex:1 1 0;
  min-width:0;
}

.nf-dock-row-secondary .nf-near-me-button {
  flex:1.8 1 0;
  min-width:0;
}

.nf-dock-row-secondary .nf-dock-contact {
  flex:.8 1 0;
  min-width:72px;
}

@media (max-width:700px) {
  .nf-universal-dock .nf-universal-dock-links,
  .nf-universal-dock .nf-home-dock-links {
    display:grid !important;
    grid-template-columns:1fr !important;
    grid-template-rows:repeat(2,auto) !important;
    gap:8px !important;
    overflow:visible !important;
    padding:0 !important;
  }

  .nf-dock-row {
    min-width:0;
    flex-wrap:nowrap;
    overflow:visible;
  }

  .nf-dock-row > button,
  .nf-dock-row > a {
    width:auto !important;
    min-height:46px !important;
    padding:8px 7px !important;
    border-radius:999px;
    font-size:15px !important;
    line-height:1.15;
    white-space:nowrap !important;
    overflow-wrap:normal !important;
  }

  .nf-dock-row-secondary .nf-near-me-button {
    flex:1.8 1 0;
    min-width:0;
    font-size:14px !important;
    letter-spacing:-.015em;
  }

  .nf-dock-row-secondary .nf-dock-contact {
    flex:.8 1 0;
    min-width:72px;
    font-size:14px !important;
  }

  .nf-universal-dock .nf-dock-row .nf-dock-social {
    flex:0 0 44px;
    width:44px !important;
    min-width:44px !important;
    height:46px !important;
    min-height:46px !important;
    padding:0 !important;
    border:0 !important;
    border-radius:0 !important;
    background:transparent !important;
    box-shadow:none !important;
  }

  .nf-universal-dock .nf-dock-row .nf-dock-social svg {
    width:25px;
    height:25px;
  }
}


/* SPACED, ROUNDED HAMBURGER NAVIGATION BUTTONS */
.nf-modern-links {
  padding:0 !important;
  border:0 !important;
  border-radius:0 !important;
  background:transparent !important;
  box-shadow:none !important;
  gap:9px !important;
}

.nf-modern-links.open {
  display:grid !important;
  gap:9px !important;
}

.nf-modern-links .btn.ghost {
  width:100% !important;
  min-height:50px !important;
  padding:12px 15px !important;
  display:flex !important;
  align-items:center !important;
  justify-content:center !important;
  text-align:center !important;
  border:1px solid rgba(255,255,255,.3) !important;
  border-radius:13px !important;
  background:rgba(31,20,12,.78) !important;
  color:#FFFFFF !important;
  font-size:16px !important;
  font-weight:700 !important;
  line-height:1.2 !important;
  letter-spacing:.01em;
  box-shadow:0 8px 20px rgba(0,0,0,.16) !important;
  backdrop-filter:blur(8px);
  -webkit-backdrop-filter:blur(8px);
  transform:none !important;
}

.nf-modern-links .btn.ghost:hover,
.nf-modern-links .btn.ghost:focus-visible {
  background:rgba(31,20,12,.9) !important;
  border-color:rgba(247,196,28,.55) !important;
  box-shadow:0 10px 24px rgba(0,0,0,.28) !important;
  transform:translateY(-1px) !important;
}

@media (max-width:640px) {
  .nf-modern-links {
    right:8px !important;
    width:calc(100vw - 16px) !important;
    max-width:none !important;
  }

  .nf-modern-links .btn.ghost {
    min-height:50px !important;
    padding:13px 14px !important;
    font-size:16px !important;
  }
}


/* FINAL EXPANDED SEARCH LAYOUT FIX */
.nf-universal-dock .nf-universal-dock-links.search-open,
.nf-universal-dock .nf-home-dock-links.search-open {
  display:none !important;
}

.nf-universal-dock .nf-site-search.open {
  width:min(760px,100%) !important;
}

.nf-universal-dock .nf-site-search.open .nf-site-search-row {
  width:100%;
  display:grid !important;
  grid-template-columns:minmax(0,1fr) auto 42px !important;
  align-items:center;
  gap:9px;
}

.nf-universal-dock .nf-site-search-close {
  grid-column:auto !important;
  width:42px !important;
  min-width:42px !important;
  max-width:42px !important;
  height:42px !important;
  min-height:42px !important;
  max-height:42px !important;
  margin:0 !important;
  padding:0 !important;
  border:2px solid rgba(255,255,255,.95) !important;
  border-radius:50% !important;
  background:#C82727 !important;
  display:grid !important;
  place-items:center !important;
  justify-self:center !important;
  align-self:center !important;
  box-shadow:0 4px 12px rgba(82,12,12,.25) !important;
}

.nf-universal-dock .nf-site-search-close svg {
  width:20px !important;
  height:20px !important;
  stroke:#FFFFFF !important;
  stroke-width:2.7 !important;
  stroke-linecap:round;
}

@media (max-width:700px) {
  .nf-universal-dock .nf-universal-dock-links.search-open,
  .nf-universal-dock .nf-home-dock-links.search-open {
    display:none !important;
  }

  .nf-universal-dock .nf-site-search.open {
    width:100% !important;
  }

  .nf-universal-dock .nf-site-search.open .nf-site-search-row {
    grid-template-columns:minmax(0,1fr) auto 40px !important;
    gap:7px;
  }

  .nf-universal-dock .nf-site-search-row input {
    min-width:0;
    width:100% !important;
  }

  .nf-universal-dock .nf-site-search-submit {
    width:auto !important;
    min-width:78px !important;
    padding-left:12px !important;
    padding-right:12px !important;
  }

  .nf-universal-dock .nf-site-search-close {
    width:40px !important;
    min-width:40px !important;
    max-width:40px !important;
    height:40px !important;
    min-height:40px !important;
    max-height:40px !important;
  }
}


/* INLINE MAGNIFYING-GLASS CONTROL */
.nf-dock-search-icon {
  flex:0 0 44px;
  width:44px !important;
  min-width:44px !important;
  height:46px;
  min-height:46px !important;
  padding:0 !important;
  display:grid !important;
  place-items:center !important;
  border:0 !important;
  border-radius:0 !important;
  background:transparent !important;
  color:#FFFFFF !important;
  box-shadow:none !important;
  cursor:pointer;
}

.nf-dock-search-icon svg {
  width:27px;
  height:27px;
  stroke:currentColor;
  stroke-width:2.1;
  stroke-linecap:round;
}

.nf-dock-search-icon:hover,
.nf-dock-search-icon:focus-visible {
  transform:scale(1.08);
  background:transparent !important;
}

.nf-universal-dock .nf-site-search.open {
  width:min(760px,100%) !important;
  margin:0 auto;
}

.nf-universal-dock .nf-site-search.open .nf-site-search-row {
  width:100%;
  display:grid !important;
  grid-template-columns:minmax(0,1fr) auto 42px !important;
  align-items:center;
  gap:9px;
}

.nf-universal-dock .nf-site-search-close {
  width:42px !important;
  min-width:42px !important;
  max-width:42px !important;
  height:42px !important;
  min-height:42px !important;
  max-height:42px !important;
  margin:0 !important;
  padding:0 !important;
  display:grid !important;
  place-items:center !important;
  border:2px solid rgba(255,255,255,.95) !important;
  border-radius:50% !important;
  background:#C82727 !important;
  box-shadow:0 4px 12px rgba(82,12,12,.24) !important;
}

.nf-universal-dock .nf-site-search-close svg {
  width:19px !important;
  height:19px !important;
  stroke:#FFFFFF !important;
  stroke-width:2.8 !important;
  stroke-linecap:round;
}

@media (max-width:700px) {
  .nf-dock-row-secondary {
    gap:5px !important;
  }

  .nf-dock-row-secondary .nf-near-me-button {
    flex:1.6 1 0;
    min-width:0;
    font-size:13.5px !important;
  }

  .nf-dock-row-secondary .nf-dock-contact {
    flex:.78 1 0;
    min-width:68px;
  }

  .nf-universal-dock .nf-dock-row .nf-dock-social,
  .nf-universal-dock .nf-dock-row .nf-dock-search-icon {
    flex:0 0 36px;
    width:36px !important;
    min-width:36px !important;
    height:46px !important;
    min-height:46px !important;
  }

  .nf-universal-dock .nf-dock-row .nf-dock-social svg,
  .nf-universal-dock .nf-dock-row .nf-dock-search-icon svg {
    width:24px;
    height:24px;
  }

  .nf-universal-dock .nf-site-search.open .nf-site-search-row {
    grid-template-columns:minmax(0,1fr) auto 40px !important;
    gap:7px;
  }

  .nf-universal-dock .nf-site-search-submit {
    width:auto !important;
    min-width:76px !important;
    padding-left:11px !important;
    padding-right:11px !important;
  }

  .nf-universal-dock .nf-site-search-close {
    width:40px !important;
    min-width:40px !important;
    max-width:40px !important;
    height:40px !important;
    min-height:40px !important;
    max-height:40px !important;
  }
}


/* HOMEPAGE CTA, WHITE FLAVOR CARDS, AND FOUNDERS IMAGE FIX */
.nf-hero-actions {
  display:flex;
  align-items:stretch;
  flex-wrap:wrap;
  gap:12px;
  margin-top:20px;
}

.nf-hero-actions .nf-modern-primary,
.nf-hero-actions .nf-modern-secondary {
  min-height:50px;
  padding:13px 19px;
  border-radius:13px;
  font:inherit;
  font-size:15px;
  font-weight:850;
  line-height:1.2;
  cursor:pointer;
}

.nf-hero-actions .nf-modern-primary {
  margin:0;
}

.nf-modern-secondary {
  border:2px solid #147FBE;
  background:#FFFFFF;
  color:#147FBE;
  box-shadow:0 8px 20px rgba(32,86,122,.12);
}

.nf-modern-secondary:hover,
.nf-modern-secondary:focus-visible {
  background:#EEF8FE;
  border-color:#0C6FA9;
  color:#0C6FA9;
  transform:translateY(-1px);
}

.nf-pick-card {
  background:#FFFFFF !important;
  box-shadow:0 10px 26px rgba(46,33,23,.12) !important;
}

.nf-pick-card:hover {
  box-shadow:0 15px 34px rgba(46,33,23,.17) !important;
}

.nf-pick-card.selected {
  box-shadow:
    0 0 0 3px rgba(247,196,28,.22),
    0 15px 34px rgba(46,33,23,.15) !important;
}

.nf-pick-image-wrap,
.nf-pick-body {
  background:#FFFFFF !important;
}

.nf-story-photo-founders {
  background:#FFFFFF;
}

.nf-story-photo-founders img {
  object-fit:contain !important;
  object-position:center top !important;
  background:#FFFFFF;
}

@media (max-width:640px) {
  .nf-hero-actions {
    display:grid;
    grid-template-columns:1fr;
    gap:10px;
    margin-top:18px;
  }

  .nf-hero-actions .nf-modern-primary,
  .nf-hero-actions .nf-modern-secondary {
    width:100%;
    min-height:50px;
    font-size:16px;
  }

  .nf-story-photo-founders img {
    object-position:center top !important;
  }
}


/* FOUNDERS IMAGE FILL AND MOBILE HERO WATERMARK LOGO */
.nf-story-photo-founders {
  overflow:hidden;
  background:#FFFFFF;
}

.nf-story-photo-founders img {
  width:100% !important;
  height:100% !important;
  object-fit:cover !important;
  object-position:center 22% !important;
  background:#FFFFFF;
}

.nf-modern-hero-copy {
  position:relative;
  min-width:0;
}

.nf-mobile-hero-logo {
  display:none;
}

@media (max-width:640px) {
  .nf-modern-hero-copy {
    overflow:hidden;
    isolation:isolate;
  }

  .nf-mobile-hero-logo {
    position:absolute;
    display:block;
    width:340px;
    height:340px;
    right:-145px;
    top:72px;
    object-fit:contain;
    opacity:.10;
    pointer-events:none;
    user-select:none;
    z-index:-1;
    transform:rotate(-7deg);
  }

  .nf-modern-hero-copy > *:not(.nf-mobile-hero-logo) {
    position:relative;
    z-index:1;
  }

  .nf-story-photo-founders img {
    object-position:center 18% !important;
  }
}

@media (min-width:641px) {
  .nf-mobile-hero-logo {
    display:none !important;
  }
}


/* FINAL MOBILE HERO LOGO SIZE AND POSITION */
@media (max-width:640px) {
  .nf-mobile-hero-logo {
    width:470px !important;
    height:470px !important;
    right:-220px !important;
    top:-75px !important;
    transform:rotate(-7deg) !important;
  }
}


/* ADMIN FLAVOR VISIBILITY, CATEGORIES, AND SPUN FEEDBACK */
.nf-admin-save-status,
.nf-admin-spun-blocked-help {
  padding:11px 13px;
  border-radius:12px;
  font-size:14px;
  font-weight:750;
  line-height:1.45;
}

.nf-admin-save-status.unsaved {
  border:1px solid #DCA400;
  background:#FFF8D8;
  color:#755400;
}

.nf-admin-save-status.saved {
  border:1px solid #61A56D;
  background:#EDF9EF;
  color:#235D2C;
}

.nf-admin-spun-blocked-help {
  border:1px solid #D88989;
  background:#FFF0F0;
  color:#8E2525;
}

.nf-admin-spun-save:disabled {
  cursor:wait;
  opacity:.72;
}

.nf-admin-flavor-category-heading {
  margin:22px 0 9px;
  padding:11px 14px;
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:12px;
  border-radius:13px;
  background:#173C52;
  color:#FFFFFF;
}

.nf-admin-flavor-category-heading > div {
  font-size:17px;
  font-weight:850;
}

.nf-admin-flavor-category-heading > span {
  font-size:13px;
  font-weight:700;
  color:rgba(255,255,255,.78);
}

.nf-admin-flavor-card.hidden {
  border-style:dashed;
  background:#F8F8F8;
  opacity:.88;
}

.nf-admin-visibility-badge {
  display:inline-flex;
  margin-left:8px;
  padding:3px 7px;
  border-radius:999px;
  font-size:11px;
  font-weight:800;
  line-height:1.2;
  vertical-align:middle;
}

.nf-admin-visibility-badge.visible {
  background:#E8F7EB;
  color:#276230;
}

.nf-admin-visibility-badge.hidden {
  background:#EFEFEF;
  color:#626262;
}

.nf-admin-out-count {
  margin-left:6px;
  color:#C82727;
  font-size:12px;
  font-weight:800;
}

.nf-admin-visibility-button {
  width:auto !important;
  min-width:132px;
  padding:7px 9px !important;
  font-size:12px !important;
  line-height:1.2;
}

.nf-admin-visibility-button.hide {
  border-color:#D88989 !important;
  color:#9C2D2D !important;
  background:#FFF5F5 !important;
}

.nf-admin-visibility-button.show {
  border-color:#61A56D !important;
  color:#276230 !important;
  background:#EDF9EF !important;
}

.nf-admin-flavor-settings {
  margin-top:8px;
  padding:12px;
  display:grid;
  grid-template-columns:minmax(0,1fr) minmax(150px,.6fr);
  gap:12px;
  border:1px solid #DCEAF3;
  border-radius:14px;
  background:#F7FBFE;
}

.nf-admin-flavor-settings label,
.nf-admin-flavor-status {
  display:grid;
  gap:6px;
}

.nf-admin-flavor-settings label > span,
.nf-admin-flavor-status > span {
  color:#5D7180;
  font-size:12px;
  font-weight:800;
  text-transform:uppercase;
  letter-spacing:.04em;
}

.nf-admin-flavor-settings select {
  min-height:44px;
  padding:9px 10px;
  border:1px solid #BFD5E2;
  border-radius:10px;
  background:#FFFFFF;
  font-size:16px;
}

.nf-admin-flavor-status strong {
  min-height:44px;
  padding:10px 12px;
  display:flex;
  align-items:center;
  border:1px solid #BFD5E2;
  border-radius:10px;
  background:#FFFFFF;
  color:#174F72;
  font-size:15px;
}

.nf-admin-spun-locked-section {
  padding:10px;
  border:1px dashed #D88989;
  border-radius:13px;
  background:#FFF8F8;
}

.nf-admin-spun-lock-note {
  margin:0 0 8px;
  padding:8px 10px;
  border-radius:9px;
  background:#FFEAEA;
  color:#8E2525;
  font-size:13px;
  font-weight:750;
  line-height:1.4;
}

.nf-admin-stock-locked {
  cursor:not-allowed !important;
  border-color:#D2D2D2 !important;
  background:#ECECEC !important;
  color:#777777 !important;
}

.nf-admin-spun-locked-section input:disabled {
  cursor:not-allowed;
  background:#ECECEC;
  color:#777777;
}

@media (max-width:700px) {
  .nf-admin-flavor-category-heading {
    align-items:flex-start;
  }

  .nf-admin-flavor-settings {
    grid-template-columns:1fr;
  }

  .nf-admin-visibility-button {
    min-width:108px;
    font-size:11.5px !important;
  }

  .nf-admin-visibility-badge {
    display:flex;
    width:max-content;
    margin:5px 0 0;
  }
}


/* LIMITED TOP PICK */
.nf-admin-top-pick-card.limited {
  border:2px solid #D88900;
  background:
    linear-gradient(145deg,#FFF8D7,#FFFFFF);
  box-shadow:0 15px 32px rgba(188,126,0,.14);
}

.nf-admin-limited-position {
  display:block;
  padding:4px 7px;
  border-radius:999px;
  background:#F7C41C;
  color:#4A3313;
  font-size:9px;
  font-weight:900;
  line-height:1.25;
  text-align:center;
  text-transform:uppercase;
  letter-spacing:.06em;
}

.nf-admin-limited-editor {
  display:grid;
  gap:11px;
  padding:13px;
  border:1px solid #E4B63B;
  border-radius:14px;
  background:#FFF9E7;
}

.nf-admin-limited-grid {
  display:grid;
  grid-template-columns:minmax(0,.65fr) minmax(0,1fr);
  gap:10px;
}

.nf-admin-limited-editor textarea {
  resize:vertical;
}

.nf-admin-limited-preview {
  display:flex;
  justify-content:space-between;
  gap:12px;
  padding:10px 12px;
  border-radius:11px;
  font-size:12px;
  line-height:1.4;
}


/* PICK YOUR FLAVORS — FINAL CARD POLISH */
.nf-flavor-section-row {
  align-items:center;
  margin-top:42px !important;
  padding-top:28px;
  border-top:1px solid #E4EBEF;
}

.nf-flavor-section-row .nf-section-title {
  color:#17120E;
  font-size:44px;
  line-height:.95;
}

.nf-flavor-section-row > .nf-section-note:last-child {
  padding:7px 11px;
  border:1px solid #BCD8E9;
  border-radius:999px;
  background:#EFF8FD;
  color:#174F72;
  font-size:11px;
  font-weight:850;
  white-space:nowrap;
}

.nf-pick-grid {
  grid-template-columns:repeat(4,minmax(0,1fr)) !important;
  gap:18px !important;
}

.nf-pick-card {
  display:flex;
  flex-direction:column;
  min-height:100%;
  border:1.5px solid #DCE7ED !important;
  border-radius:23px !important;
  background:#FFFFFF !important;
  box-shadow:
    0 10px 25px rgba(32,86,122,.08),
    0 3px 8px rgba(46,33,23,.05) !important;
  overflow:hidden;
  transition:
    transform .22s ease,
    border-color .22s ease,
    box-shadow .22s ease !important;
}

.nf-pick-card:hover,
.nf-animations-ready
.nf-pick-card.nf-reveal.nf-reveal-visible:hover {
  transform:translateY(-5px) !important;
  border-color:#8FC5E3 !important;
  box-shadow:
    0 18px 36px rgba(32,86,122,.13),
    0 6px 14px rgba(46,33,23,.07) !important;
}

.nf-pick-card.selected {
  border-color:#E1A100 !important;
  background:#FFFDF6 !important;
  box-shadow:
    0 0 0 3px rgba(247,196,28,.22),
    0 17px 34px rgba(181,116,0,.14) !important;
}

.nf-pick-image-wrap {
  height:205px !important;
  flex-shrink:0;
  border-bottom:1px solid #DFEAF0;
  background:
    radial-gradient(
      circle at 50% 52%,
      rgba(247,196,28,.18) 0%,
      rgba(247,196,28,.08) 36%,
      transparent 66%
    ),
    linear-gradient(150deg,#F8FCFE 0%,#FFFFFF 58%,#FFF9E8 100%) !important;
}

.nf-pick-card.selected .nf-pick-image-wrap {
  border-bottom-color:#E9D38C;
  background:
    radial-gradient(
      circle at 50% 52%,
      rgba(247,196,28,.28) 0%,
      rgba(247,196,28,.10) 42%,
      transparent 70%
    ),
    linear-gradient(150deg,#FFFDF4,#FFFFFF) !important;
}

.nf-pick-image {
  padding:14px !important;
  filter:drop-shadow(0 15px 14px rgba(59,37,17,.16)) !important;
  transition:transform .25s ease,filter .25s ease;
}

.nf-pick-card:hover .nf-pick-image {
  transform:scale(1.035);
  filter:drop-shadow(0 18px 17px rgba(59,37,17,.19)) !important;
}

.nf-pick-selected-badge {
  position:absolute;
  top:12px;
  right:12px;
  z-index:2;
  max-width:calc(100% - 24px);
  padding:6px 9px;
  border:2px solid #FFFFFF;
  border-radius:999px;
  background:#F7C41C;
  color:#3F2B00;
  box-shadow:0 5px 13px rgba(133,88,0,.18);
  font-size:9px;
  font-weight:950;
  line-height:1;
  text-transform:uppercase;
  letter-spacing:.06em;
  white-space:nowrap;
}

.nf-pick-body {
  flex:1;
  min-height:156px !important;
  padding:17px 16px 16px !important;
  background:#FFFFFF !important;
}

.nf-pick-card.selected .nf-pick-body {
  background:#FFFDF6 !important;
}

.nf-pick-name {
  min-height:46px !important;
  color:#17120E;
  font-size:17px !important;
  line-height:1.25 !important;
  font-weight:900 !important;
}

.nf-pick-stock {
  min-height:38px !important;
  display:flex;
  align-items:center;
  margin:7px 0 13px !important;
  padding:7px 9px;
  border:1px solid #DDEAF1;
  border-radius:10px;
  background:#F4F9FC;
  color:#526A78 !important;
  font-size:11.5px !important;
  font-weight:750 !important;
  line-height:1.35 !important;
}

.nf-pick-card.selected .nf-pick-stock {
  border-color:#EBD78E;
  background:#FFF7D8;
  color:#6E5200 !important;
}

.nf-pick-add {
  min-height:44px;
  border-radius:13px !important;
  background:linear-gradient(145deg,#6FAFD5,#3F87BA) !important;
  color:#FFFFFF !important;
  font-size:13px;
  letter-spacing:.01em;
  box-shadow:0 7px 15px rgba(63,135,186,.22) !important;
  transition:
    transform .16s ease,
    box-shadow .16s ease,
    background .16s ease;
}

.nf-pick-add:hover:not(:disabled) {
  transform:translateY(-1px);
  background:linear-gradient(145deg,#7BB9DD,#498FC0) !important;
  box-shadow:0 9px 19px rgba(63,135,186,.27) !important;
}

.nf-pick-add:disabled,
.nf-pick-qty-btn:disabled {
  cursor:not-allowed;
  opacity:.48;
  box-shadow:none !important;
}

.nf-pick-controls {
  min-height:46px;
  padding:4px;
  border:1px solid #BCD8E9;
  border-radius:14px;
  background:#EAF6FD;
}

.nf-pick-qty-btn {
  width:38px !important;
  height:38px !important;
  border-radius:11px !important;
  background:#F7C41C !important;
  color:#17120E !important;
  box-shadow:0 4px 10px rgba(181,116,0,.16) !important;
}

.nf-pick-qty {
  color:#174F72;
  font-size:17px;
  font-weight:950;
}

@media (max-width:980px) {
  .nf-pick-grid {
    grid-template-columns:repeat(3,minmax(0,1fr)) !important;
  }
}

@media (max-width:680px) {
  .nf-flavor-section-row {
    align-items:flex-end;
    gap:10px;
    margin-top:34px !important;
    padding-top:22px;
  }

  .nf-flavor-section-row .nf-section-title {
    font-size:34px;
  }

  .nf-flavor-section-row .nf-section-note {
    font-size:11px;
  }

  .nf-flavor-section-row > .nf-section-note:last-child {
    padding:6px 8px;
    font-size:9.5px;
  }

  .nf-pick-grid {
    grid-template-columns:repeat(2,minmax(0,1fr)) !important;
    gap:12px !important;
  }

  .nf-pick-card {
    border-radius:19px !important;
  }

  .nf-pick-image-wrap {
    height:158px !important;
  }

  .nf-pick-image {
    padding:9px !important;
  }

  .nf-pick-body {
    min-height:148px !important;
    padding:13px 11px 12px !important;
  }

  .nf-pick-name {
    min-height:38px !important;
    font-size:14.5px !important;
  }

  .nf-pick-stock {
    min-height:34px !important;
    margin:6px 0 10px !important;
    padding:6px 7px;
    font-size:10.5px !important;
  }

  .nf-pick-selected-badge {
    top:8px;
    right:8px;
    padding:5px 7px;
    font-size:7.5px;
  }

  .nf-pick-add {
    min-height:41px;
    padding:9px 7px !important;
    font-size:12px;
  }

  .nf-pick-controls {
    min-height:43px;
  }

  .nf-pick-qty-btn {
    width:34px !important;
    height:34px !important;
  }
}

@media (max-width:390px) {
  .nf-pick-image-wrap {
    height:145px !important;
  }

  .nf-pick-grid {
    gap:9px !important;
  }
}


/* NECTARFUSIONS DIFFERENCE — PAGE POLISH */
.nf-difference-page {
  padding-bottom:0 !important;
  background:
    linear-gradient(
      180deg,
      #FFFFFF 0%,
      #FFFFFF 34%,
      #F8FBFD 70%,
      #FFFFFF 100%
    );
}

.nf-difference-main {
  padding-top:30px !important;
  padding-bottom:92px !important;
}

.nf-difference-intro {
  margin-bottom:46px;
  padding:38px 40px 34px;
  overflow:hidden;
  position:relative;
  border:1px solid #D8E8F1;
  border-radius:30px;
  background:
    radial-gradient(
      circle at 92% 12%,
      rgba(247,196,28,.20),
      transparent 34%
    ),
    radial-gradient(
      circle at 4% 100%,
      rgba(36,160,237,.12),
      transparent 38%
    ),
    linear-gradient(145deg,#FFFFFF,#F7FBFE);
  box-shadow:
    0 18px 42px rgba(32,86,122,.09),
    0 5px 13px rgba(46,33,23,.04);
}

.nf-difference-intro::after {
  content:"";
  position:absolute;
  top:-80px;
  right:-65px;
  width:220px;
  height:220px;
  border:28px solid rgba(247,196,28,.10);
  border-radius:50%;
  pointer-events:none;
}

.nf-difference-intro .nf-modern-kicker,
.nf-difference-intro h2,
.nf-difference-intro p,
.nf-difference-jump {
  position:relative;
  z-index:1;
}

.nf-difference-intro h2 {
  max-width:790px;
  margin:10px 0 14px;
  color:#17120E;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:54px;
  line-height:.94;
  letter-spacing:.015em;
}

.nf-difference-intro > p {
  max-width:780px;
  margin:0;
  color:#52616A;
  font-size:16px;
  font-weight:600;
  line-height:1.7;
}

.nf-difference-jump {
  display:grid;
  gap:10px;
  margin-top:26px;
  padding-top:22px;
  border-top:1px solid #DCE9F0;
}

.nf-difference-jump > span {
  color:#7B5821;
  font-size:10px;
  font-weight:900;
  text-transform:uppercase;
  letter-spacing:.13em;
}

.nf-difference-jump > div {
  display:flex;
  flex-wrap:wrap;
  gap:8px;
}

.nf-difference-jump button {
  min-height:38px;
  padding:8px 13px;
  border:1px solid #BBD9EA;
  border-radius:999px;
  background:#FFFFFF;
  color:#174F72;
  font:inherit;
  font-size:11.5px;
  font-weight:850;
  line-height:1.15;
  cursor:pointer;
  box-shadow:0 4px 10px rgba(32,86,122,.05);
  transition:
    transform .16s ease,
    border-color .16s ease,
    background .16s ease,
    box-shadow .16s ease;
}

.nf-difference-jump button:hover,
.nf-difference-jump button:focus-visible {
  transform:translateY(-1px);
  border-color:#147FBE;
  background:#EAF6FD;
  box-shadow:0 7px 15px rgba(32,86,122,.10);
}

.nf-difference-story {
  grid-template-columns:minmax(430px,1.02fr) minmax(0,.98fr) !important;
  align-items:start !important;
  gap:54px !important;
  margin-bottom:54px;
}

.nf-story-gallery-three {
  min-height:735px !important;
}

.nf-story-photo {
  display:grid;
  grid-template-rows:minmax(0,1fr) auto;
  border:1px solid #D9E5EB !important;
  border-radius:27px !important;
  background:#FFFFFF !important;
  box-shadow:
    0 20px 42px rgba(32,86,122,.12),
    0 5px 12px rgba(46,33,23,.06) !important;
}

.nf-story-photo img {
  min-width:0;
  min-height:0;
}

.nf-story-photo figcaption {
  padding:12px 15px !important;
  border-top:1px solid #E5EDF1;
  background:rgba(255,255,255,.98) !important;
  color:#52616A !important;
  font-size:11px !important;
  font-weight:800 !important;
  line-height:1.45 !important;
  text-align:left;
}

.nf-story-photo-founders {
  width:86% !important;
  height:455px !important;
  border-color:#C9DFEB !important;
}

.nf-story-gallery-three .nf-story-photo-primary {
  top:390px !important;
  width:65% !important;
  height:292px !important;
  border:6px solid #FFFFFF !important;
}

.nf-story-gallery-three .nf-story-photo-secondary {
  width:55% !important;
  height:258px !important;
  border:6px solid #FFFFFF !important;
}

.nf-story-copy {
  padding:34px 35px 36px;
  border:1px solid #E3E9EC;
  border-radius:28px;
  background:#FFFFFF;
  box-shadow:
    0 17px 38px rgba(32,86,122,.08),
    0 4px 10px rgba(46,33,23,.04);
}

.nf-story-copy h2 {
  margin-top:8px;
  margin-bottom:20px;
  font-size:58px !important;
  line-height:.9;
}

.nf-story-copy p {
  color:#536069 !important;
  font-size:15px !important;
  line-height:1.78 !important;
}

.nf-story-opening {
  margin-bottom:22px !important;
  padding:16px 18px;
  border-left:5px solid #147FBE;
  border-radius:0 14px 14px 0;
  background:#EFF8FD;
  color:#174F72 !important;
  font-size:18px !important;
  line-height:1.55 !important;
}

.nf-story-closing {
  margin-top:24px !important;
  padding:18px 19px !important;
  border-top:0 !important;
  border-left:5px solid #F2AA00;
  border-radius:0 14px 14px 0;
  background:#FFF7D8;
  color:#4A3510 !important;
  line-height:1.65 !important;
}

.nf-difference-section {
  position:relative;
  grid-template-columns:82px minmax(0,1fr) !important;
  gap:28px !important;
  max-width:980px !important;
  margin-top:20px !important;
  padding:38px 40px !important;
  overflow:hidden;
  border:1px solid #DCE7ED !important;
  border-radius:27px !important;
  background:
    linear-gradient(145deg,#FFFFFF 0%,#F8FBFD 100%) !important;
  box-shadow:
    0 13px 30px rgba(32,86,122,.07),
    0 4px 10px rgba(46,33,23,.035) !important;
  transition:
    transform .2s ease,
    border-color .2s ease,
    box-shadow .2s ease;
}

.nf-difference-section::before {
  content:"";
  position:absolute;
  top:24px;
  bottom:24px;
  left:0;
  width:5px;
  border-radius:0 999px 999px 0;
  background:linear-gradient(180deg,#72B7E4,#147FBE);
}

.nf-difference-section:hover {
  transform:translateY(-3px);
  border-color:#AFD2E5 !important;
  box-shadow:
    0 18px 38px rgba(32,86,122,.11),
    0 6px 14px rgba(46,33,23,.05) !important;
}

.nf-difference-number {
  width:70px;
  height:70px;
  display:grid;
  place-items:center;
  border:1px solid #BBD9EA;
  border-radius:20px;
  background:#EAF6FD;
  color:#147FBE !important;
  font-size:39px !important;
  line-height:1 !important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,.8);
}

.nf-difference-section h3 {
  margin:6px 0 13px !important;
  font-size:42px !important;
  line-height:.96 !important;
}

.nf-difference-section p {
  max-width:760px;
  color:#536069 !important;
  font-size:15.5px !important;
  line-height:1.76 !important;
}

.nf-difference-section .nf-modern-kicker {
  color:#147FBE;
}

.nf-difference-final {
  border-color:#E2B73B !important;
  background:
    radial-gradient(
      circle at 92% 10%,
      rgba(247,196,28,.22),
      transparent 34%
    ),
    linear-gradient(145deg,#FFFDF4,#FFF8D9) !important;
  box-shadow:
    0 16px 36px rgba(181,116,0,.12),
    0 4px 10px rgba(46,33,23,.04) !important;
}

.nf-difference-final::before {
  background:linear-gradient(180deg,#F7C41C,#D88D00);
}

.nf-difference-final .nf-difference-number {
  border-color:#E3BB42;
  background:#F7C41C;
  color:#3F2B00 !important;
}

.nf-difference-final .nf-modern-kicker {
  color:#A56800;
}

.nf-difference-final .nf-modern-primary {
  min-height:49px;
  margin-top:14px;
  padding:13px 22px;
  font-size:15px;
}

@media (max-width:900px) {
  .nf-difference-story {
    grid-template-columns:1fr !important;
    gap:30px !important;
  }

  .nf-story-gallery-three {
    width:min(100%,680px);
    margin:0 auto;
  }

  .nf-story-copy {
    width:min(100%,760px);
    margin:0 auto;
  }
}

@media (max-width:700px) {
  .nf-difference-main {
    padding-top:18px !important;
    padding-bottom:58px !important;
  }

  .nf-difference-intro {
    margin-bottom:30px;
    padding:27px 21px 23px;
    border-radius:24px;
  }

  .nf-difference-intro h2 {
    margin-top:8px;
    font-size:42px;
  }

  .nf-difference-intro > p {
    font-size:14.5px;
    line-height:1.65;
  }

  .nf-difference-jump {
    margin-top:20px;
    padding-top:18px;
  }

  .nf-difference-jump > div {
    flex-wrap:nowrap;
    overflow-x:auto;
    padding:1px 1px 5px;
    scrollbar-width:none;
  }

  .nf-difference-jump > div::-webkit-scrollbar {
    display:none;
  }

  .nf-difference-jump button {
    flex:0 0 auto;
  }

  .nf-story-gallery-three {
    min-height:0 !important;
    display:grid;
    grid-template-columns:1fr 1fr;
    gap:12px;
  }

  .nf-story-photo-founders,
  .nf-story-gallery-three .nf-story-photo-primary,
  .nf-story-gallery-three .nf-story-photo-secondary {
    position:relative !important;
    inset:auto !important;
    width:100% !important;
    border:1px solid #D9E5EB !important;
  }

  .nf-story-photo-founders {
    grid-column:1 / -1;
    height:360px !important;
  }

  .nf-story-gallery-three .nf-story-photo-primary,
  .nf-story-gallery-three .nf-story-photo-secondary {
    height:245px !important;
  }

  .nf-story-copy {
    padding:26px 21px 27px;
    border-radius:23px;
  }

  .nf-story-copy h2 {
    font-size:47px !important;
  }

  .nf-story-opening {
    padding:14px 15px;
    font-size:16px !important;
  }

  .nf-difference-section {
    grid-template-columns:58px minmax(0,1fr) !important;
    gap:14px !important;
    padding:25px 19px 25px 17px !important;
    border-radius:22px !important;
  }

  .nf-difference-section::before {
    top:18px;
    bottom:18px;
    width:4px;
  }

  .nf-difference-number {
    width:52px;
    height:52px;
    border-radius:15px;
    font-size:30px !important;
  }

  .nf-difference-section h3 {
    margin-top:4px !important;
    font-size:32px !important;
  }

  .nf-difference-section p {
    font-size:14px !important;
    line-height:1.68 !important;
  }
}

@media (max-width:470px) {
  .nf-story-gallery-three {
    grid-template-columns:1fr;
  }

  .nf-story-photo-founders {
    grid-column:auto;
    height:320px !important;
  }

  .nf-story-gallery-three .nf-story-photo-primary,
  .nf-story-gallery-three .nf-story-photo-secondary {
    height:265px !important;
  }

  .nf-difference-intro h2 {
    font-size:38px;
  }

  .nf-difference-section {
    grid-template-columns:48px minmax(0,1fr) !important;
    gap:12px !important;
    padding-left:14px !important;
    padding-right:14px !important;
  }

  .nf-difference-number {
    width:45px;
    height:45px;
    border-radius:13px;
    font-size:27px !important;
  }

  .nf-difference-section h3 {
    font-size:29px !important;
  }
}


/* DIFFERENCE PAGE — STICKY NAVIGATION, CAPTIONS, AND STORY LOGO */
.nf-difference-intro {
  margin-bottom:0 !important;
  border-bottom:0 !important;
  border-radius:30px 30px 0 0 !important;
}

.nf-difference-jump-sticky {
  position:sticky;
  top:76px;
  z-index:105;
  margin:0 0 46px;
  padding:18px 20px 20px;
  border:1px solid #D8E8F1;
  border-top:1px solid #DCE9F0;
  border-radius:0 0 25px 25px;
  background:rgba(255,255,255,.96);
  box-shadow:
    0 14px 28px rgba(32,86,122,.10),
    0 4px 10px rgba(46,33,23,.04);
  backdrop-filter:blur(16px);
  -webkit-backdrop-filter:blur(16px);
}

.nf-difference-jump-sticky > span {
  color:#8A5A00;
  font-size:11px;
  font-weight:950;
  letter-spacing:.14em;
}

.nf-difference-jump-sticky > div {
  display:grid;
  grid-template-columns:repeat(8,minmax(0,1fr));
  gap:10px;
  overflow:visible;
}

.nf-difference-jump-sticky button {
  width:100%;
  min-width:0;
  min-height:54px;
  display:flex;
  align-items:center;
  justify-content:center;
  padding:10px 8px;
  border-width:1.5px;
  border-radius:15px;
  font-size:13.5px;
  font-weight:900;
  line-height:1.2;
  text-align:center;
  white-space:normal;
}

.nf-difference-jump-sticky button:hover,
.nf-difference-jump-sticky button:focus-visible {
  background:#EAF6FD;
  border-color:#147FBE;
  color:#0C6FA9;
}

.nf-about-anchor {
  scroll-margin-top:190px !important;
}

.nf-difference-story {
  align-items:stretch !important;
}

.nf-story-gallery-three {
  align-self:stretch !important;
  height:100%;
  min-height:790px !important;
  isolation:isolate;
  overflow:visible;
}

.nf-story-photo {
  overflow:hidden !important;
}

.nf-story-photo figcaption {
  position:relative;
  z-index:6;
  min-height:62px;
  display:flex;
  align-items:center;
  padding:13px 16px !important;
  overflow:visible;
  white-space:normal;
  font-size:12.5px !important;
  line-height:1.45 !important;
}

.nf-story-photo-founders {
  height:455px !important;
}

.nf-story-gallery-three .nf-story-photo-primary {
  top:455px !important;
  height:292px !important;
}

.nf-story-gallery-three .nf-story-photo-secondary {
  bottom:0 !important;
  height:258px !important;
}

.nf-story-watermark-logo {
  position:absolute;
  left:-185px;
  bottom:-20px;
  z-index:0;
  width:620px;
  height:620px;
  object-fit:contain;
  opacity:.075;
  transform:rotate(-10deg);
  pointer-events:none;
  user-select:none;
  filter:drop-shadow(0 18px 34px rgba(32,86,122,.10));
}

.nf-animations-ready .nf-story-watermark-logo {
  opacity:0;
  transform:translate3d(-35px,28px,0) rotate(-14deg);
  transition:
    opacity 1.2s ease .2s,
    transform 1.6s cubic-bezier(.16,1,.3,1) .2s;
}

.nf-animations-ready
.nf-story-gallery.nf-reveal.nf-reveal-visible
.nf-story-watermark-logo {
  opacity:.075;
  transform:translate3d(0,0,0) rotate(-10deg);
}

@media (max-width:1000px) {
  .nf-difference-jump-sticky > div {
    grid-template-columns:repeat(4,minmax(0,1fr));
  }
}

@media (max-width:700px) {
  .nf-difference-intro {
    border-radius:24px 24px 0 0 !important;
  }

  .nf-difference-jump-sticky {
    top:66px;
    margin-bottom:30px;
    padding:12px 12px 14px;
    border-radius:0 0 20px 20px;
  }

  .nf-difference-jump-sticky > span {
    font-size:10px;
  }

  .nf-difference-jump-sticky > div {
    display:flex;
    grid-template-columns:none;
    gap:8px;
    overflow-x:auto;
    padding:1px 1px 5px;
    scrollbar-width:none;
  }

  .nf-difference-jump-sticky > div::-webkit-scrollbar {
    display:none;
  }

  .nf-difference-jump-sticky button {
    flex:0 0 154px;
    min-height:48px;
    font-size:13px;
  }

  .nf-about-anchor {
    scroll-margin-top:165px !important;
  }

  .nf-story-gallery-three {
    height:auto;
    min-height:0 !important;
  }

  .nf-story-watermark-logo {
    display:none;
  }

  .nf-story-photo figcaption {
    min-height:58px;
    font-size:11.5px !important;
  }

  .nf-story-photo-founders,
  .nf-story-gallery-three .nf-story-photo-primary,
  .nf-story-gallery-three .nf-story-photo-secondary {
    position:relative !important;
    inset:auto !important;
  }
}


/* DIFFERENCE STORY — INTENTIONAL IMAGE GALLERY */
.nf-difference-page {

  overflow-x:clip !important;
}

.nf-story-photo figcaption {
  justify-content:center !important;
  text-align:center !important;
  padding:13px 12px !important;
  white-space:normal !important;
}

.nf-story-gallery-three {
  display:grid !important;
  grid-template-columns:repeat(2,minmax(0,1fr)) !important;
  grid-template-rows:auto auto;
  gap:16px !important;
  align-content:start !important;
  min-height:0 !important;
  position:relative;
  isolation:isolate;
}

.nf-story-photo-founders,
.nf-story-gallery-three .nf-story-photo-primary,
.nf-story-gallery-three .nf-story-photo-secondary {
  position:relative !important;
  inset:auto !important;
  width:100% !important;
  margin:0 !important;
  border:1px solid #D9E5EB !important;
  z-index:2;
}

.nf-story-photo-founders {
  grid-column:1 / -1;
  grid-row:1;
  height:430px !important;
}

.nf-story-gallery-three .nf-story-photo-primary {
  grid-column:1;
  grid-row:2;
  height:270px !important;
}

.nf-story-gallery-three .nf-story-photo-secondary {
  grid-column:2;
  grid-row:2;
  height:270px !important;
}

.nf-story-photo-founders figcaption {
  min-height:62px;
  font-size:12px !important;
}

.nf-story-gallery-three .nf-story-photo-primary figcaption,
.nf-story-gallery-three .nf-story-photo-secondary figcaption {
  min-height:70px;
  font-size:11.5px !important;
}

@media (min-width:901px) {
  .nf-story-gallery-three {
    height:100% !important;
    padding-bottom:190px;
  }

  .nf-story-watermark-logo {
    position:absolute !important;
    left:-205px !important;
    right:auto !important;
    top:auto !important;
    bottom:-125px !important;
    width:610px !important;
    height:610px !important;
    max-width:none !important;
    margin:0 !important;
    opacity:.065 !important;
    transform:rotate(-9deg) !important;
    z-index:0 !important;
  }

  .nf-animations-ready .nf-story-watermark-logo {
    opacity:0 !important;
    transform:
      translate3d(-34px,28px,0)
      rotate(-13deg) !important;
  }

  .nf-animations-ready
  .nf-story-gallery.nf-reveal.nf-reveal-visible
  .nf-story-watermark-logo {
    opacity:.065 !important;
    transform:
      translate3d(0,0,0)
      rotate(-9deg) !important;
  }
}

@media (max-width:900px) {
  .nf-story-gallery-three {
    width:min(100%,720px);
    height:auto !important;
    margin:0 auto;
    padding-bottom:0;
  }

  .nf-story-photo-founders {
    height:430px !important;
  }

  .nf-story-gallery-three .nf-story-photo-primary,
  .nf-story-gallery-three .nf-story-photo-secondary {
    height:275px !important;
  }

  .nf-story-watermark-logo {
    display:none !important;
  }
}

@media (max-width:600px) {
  .nf-story-gallery-three {
    grid-template-columns:1fr !important;
    gap:13px !important;
  }

  .nf-story-photo-founders,
  .nf-story-gallery-three .nf-story-photo-primary,
  .nf-story-gallery-three .nf-story-photo-secondary {
    grid-column:1;
    grid-row:auto;
  }

  .nf-story-photo-founders {
    height:360px !important;
  }

  .nf-story-gallery-three .nf-story-photo-primary,
  .nf-story-gallery-three .nf-story-photo-secondary {
    height:300px !important;
  }

  .nf-story-photo figcaption,
  .nf-story-photo-founders figcaption,
  .nf-story-gallery-three .nf-story-photo-primary figcaption,
  .nf-story-gallery-three .nf-story-photo-secondary figcaption {
    min-height:58px;
    padding:12px 11px !important;
    font-size:11px !important;
  }
}


/* DIFFERENCE STORY — FEATURED FAMILY STATEMENT */
.nf-story-family-statement {
  position:relative;
  z-index:3;
  grid-column:1 / -1;
  grid-row:3;
  margin-top:8px;
  padding:31px 32px 34px;
  overflow:hidden;
  isolation:isolate;
  border:1px solid #D6E5ED;
  border-radius:27px;
  background:
    radial-gradient(
      circle at 94% 12%,
      rgba(247,196,28,.19),
      transparent 34%
    ),
    linear-gradient(
      145deg,
      rgba(255,255,255,.90),
      rgba(246,251,254,.88)
    );
  box-shadow:
    0 18px 38px rgba(32,86,122,.10),
    0 5px 12px rgba(46,33,23,.04);
}

.nf-story-family-statement::before {
  content:"";
  position:absolute;
  top:23px;
  bottom:23px;
  left:0;
  width:7px;
  border-radius:0 999px 999px 0;
  background:
    linear-gradient(
      180deg,
      #F7C41C 0%,
      #D88D00 34%,
      #D95F27 62%,
      #147FBE 100%
    );
}

.nf-story-family-statement::after {
  content:"";
  position:absolute;
  right:-75px;
  bottom:-95px;
  z-index:-1;
  width:260px;
  height:260px;
  border:30px solid rgba(20,127,190,.055);
  border-radius:50%;
  pointer-events:none;
}

.nf-story-family-kicker {
  margin:0 0 13px;
  color:#A56800;
  font-size:11px;
  font-weight:950;
  line-height:1.2;
  text-transform:uppercase;
  letter-spacing:.17em;
}

.nf-story-family-statement p {
  max-width:760px;
  margin:0;
  color:#17120E;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:clamp(38px,3.4vw,56px);
  font-weight:400;
  line-height:.98;
  letter-spacing:.012em;
  text-wrap:balance;
}

.nf-family-word {
  display:inline;
  font-size:1.08em;
  font-weight:950;
  line-height:inherit;
}

.nf-family-word-gold {
  color:#D88D00;
}

.nf-family-word-blue {
  color:#147FBE;
}

.nf-family-word-orange {
  color:#D95F27;
}

@media (min-width:901px) {
  .nf-story-gallery-three {
    padding-bottom:0 !important;
  }

  .nf-story-watermark-logo {
    left:-180px !important;
    bottom:35px !important;
    width:590px !important;
    height:590px !important;
    opacity:.07 !important;
  }

  .nf-animations-ready .nf-story-watermark-logo {
    opacity:0 !important;
  }

  .nf-animations-ready
  .nf-story-gallery.nf-reveal.nf-reveal-visible
  .nf-story-watermark-logo {
    opacity:.07 !important;
  }
}

@media (max-width:900px) {
  .nf-story-family-statement {
    grid-column:1 / -1;
    grid-row:3;
    padding:27px 26px 30px;
  }

  .nf-story-family-statement p {
    font-size:clamp(34px,5.5vw,48px);
  }
}

@media (max-width:600px) {
  .nf-story-family-statement {
    grid-column:1;
    grid-row:auto;
    margin-top:2px;
    padding:24px 21px 27px;
    border-radius:22px;
  }

  .nf-story-family-statement::before {
    top:18px;
    bottom:18px;
    width:5px;
  }

  .nf-story-family-kicker {
    margin-bottom:10px;
    font-size:10px;
  }

  .nf-story-family-statement p {
    font-size:31px;
    line-height:1.01;
  }
}

@media (max-width:390px) {
  .nf-story-family-statement {
    padding:21px 18px 24px;
  }

  .nf-story-family-statement p {
    font-size:27px;
  }
}


/* DIFFERENCE PAGE — FINAL TEXT AND MOTION REFINEMENT */
.nf-difference-intro h2 {
  color:#147FBE !important;
}

.nf-story-opening-second-line {
  display:inline-block;
  margin-top:3px;
}

.nf-animations-ready .nf-difference-intro.nf-reveal,
.nf-animations-ready .nf-story-family-statement.nf-reveal {
  opacity:0;
  transform:translate3d(0,18px,0) scale(.992);
  transition:
    opacity .72s cubic-bezier(.22,1,.36,1)
      var(--nf-reveal-delay,0ms),
    transform .84s cubic-bezier(.22,1,.36,1)
      var(--nf-reveal-delay,0ms);
}

.nf-animations-ready
.nf-difference-intro.nf-reveal.nf-reveal-visible,
.nf-animations-ready
.nf-story-family-statement.nf-reveal.nf-reveal-visible {
  opacity:1;
  transform:translate3d(0,0,0) scale(1);
}


/* DIFFERENCE PAGE — VERIFIED STICKY AND HEADING FIX */
.nf-difference-page {
  overflow-x:clip !important;
  overflow-y:visible !important;
}

.nf-difference-main {
  overflow:visible !important;
  contain:none !important;
}

.nf-difference-intro h2 {
  color:#147FBE !important;
}

.nf-difference-intro-line {
  display:block !important;
}

.nf-difference-intro-second-line {
  margin-top:2px;
}

.nf-difference-jump-sticky {
  position:-webkit-sticky !important;
  position:sticky !important;
  top:76px !important;
  z-index:109 !important;
  align-self:start !important;
}

@media (max-width:700px) {
  .nf-difference-jump-sticky {
    top:66px !important;
  }
}


/* MOBILE STACKING + SAFE AREA POLISH */
html {
  -webkit-text-size-adjust: 100%;
}

.nf {
  overflow-x: clip;
}

:root {
  --nf-safe-bottom: calc(env(safe-area-inset-bottom) + 18px);
}

/* 1) TOP PICKS + LIMITED FLAVOR: stack full-width on mobile */
@media (max-width: 760px) {
  .nf-top-grid,
  .nf-top-picks-grid,
  .nf-top-picks-list,
  .nf-top-picks-row {
    display: grid !important;
    grid-template-columns: 1fr !important;
    gap: 16px !important;
  }

  .nf-top-grid > *,
  .nf-top-picks-grid > *,
  .nf-top-picks-list > *,
  .nf-top-picks-row > * {
    width: 100% !important;
    max-width: none !important;
    margin: 0 !important;
  }

  .nf-top-card,
  .nf-top-card-limited,
  .nf-top-pick-card {
    width: 100% !important;
    max-width: none !important;
    min-height: auto !important;
  }

  /* 2) PICK YOUR FLAVORS: one card per row on mobile */
  .nf-pick-grid {
    display: grid !important;
    grid-template-columns: 1fr !important;
    gap: 14px !important;
  }

  .nf-pick-card {
    width: 100% !important;
    max-width: none !important;
  }

  .nf-pick-name,
  .nf-pick-card h3 {
    font-size: 18px !important;
    line-height: 1.15 !important;
  }

  .nf-pick-stock,
  .nf-pick-add,
  .nf-pick-controls,
  .nf-pick-card button {
    font-size: 16px !important;
  }

  /* 3) ADMIN MOBILE ZOOM FIX
     iPhone/Chrome zooms inputs if font-size is under 16px */
  input,
  select,
  textarea {
    font-size: 16px !important;
  }

  .nf-admin-top-pick-fields input,
  .nf-admin-top-pick-fields select,
  .nf-admin-top-pick-fields textarea,
  .nf-admin-limited-editor input,
  .nf-admin-limited-editor textarea {
    font-size: 16px !important;
  }
}

/* 4) FIX BOTTOM GAP UNDER BLUE ORDER BAR IN MOBILE CHROME / GOOGLE */
.nf [class*="order-bar"],
.nf [class*="orderbar"],
.nf [class*="bottom-order"],
.nf [class*="mobile-order"],
.nf [class*="cart-bar"],
.nf [class*="summary-bar"],
.nf [class*="sticky-order"] {
  left: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  padding-bottom: var(--nf-safe-bottom) !important;
  transform: translateZ(0);
  -webkit-transform: translateZ(0);
}

.nf [class*="order-bar"]::after,
.nf [class*="orderbar"]::after,
.nf [class*="bottom-order"]::after,
.nf [class*="mobile-order"]::after,
.nf [class*="cart-bar"]::after,
.nf [class*="summary-bar"]::after,
.nf [class*="sticky-order"]::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: calc(-1 * var(--nf-safe-bottom));
  height: var(--nf-safe-bottom);
  background: inherit;
  pointer-events: none;
}

@supports (height: 100dvh) {
  .nf,
  .nf-modern,
  .nf-page {
    min-height: 100dvh;
  }
}


/* MOBILE TOP PICKS — IMAGE-FIRST PRODUCT CARDS */
@media (max-width:760px) {
  .nf-top-grid {
    grid-template-columns:1fr !important;
    gap:22px !important;
  }

  .nf-top-card,
  .nf-top-card:hover,
  .nf-top-card.selected,
  .nf-top-card-limited,
  .nf-top-card-limited:hover,
  .nf-top-card-limited.selected {
    display:grid !important;
    grid-template-columns:1fr !important;
    width:100% !important;
    max-width:none !important;
    min-height:0 !important;
    height:auto !important;
    margin:0 !important;
    padding:0 !important;
    overflow:hidden !important;
    border-radius:28px !important;
    transform:none !important;
    box-shadow:
      0 17px 38px rgba(36,71,91,.13),
      0 3px 9px rgba(36,71,91,.08) !important;
  }

  /* Regular Top Picks */
  .nf-top-card:not(.nf-top-card-limited) {
    grid-template-areas:
      "image"
      "name"
      "tagline"
      "price";
    border:2px solid #E6B321 !important;
    background:
      linear-gradient(
        145deg,
        #FFF9DF 0%,
        #FFED9A 100%
      ) !important;
  }

  .nf-top-card:not(.nf-top-card-limited)
  .nf-top-image-shell {
    grid-area:image;
    position:relative;
    width:100%;
    aspect-ratio:4 / 3;
    margin:0 !important;
    padding:14px !important;
    overflow:hidden;
    border-bottom:1px solid rgba(197,139,0,.18);
    background:#FFFFFF;
  }

  .nf-top-card:not(.nf-top-card-limited)
  .nf-top-image-shell img {
    width:100% !important;
    height:100% !important;
    max-height:none !important;
    aspect-ratio:auto !important;
    object-fit:contain !important;
    border-radius:20px !important;
    background:#FFFFFF;
  }

  .nf-top-card:not(.nf-top-card-limited)
  .nf-top-name-above {
    grid-area:name;
    margin:0 !important;
    padding:19px 20px 0 !important;
    color:#17120E !important;
    font-size:32px !important;
    font-weight:950 !important;
    line-height:1.05 !important;
    letter-spacing:-.025em !important;
    text-align:left !important;
  }

  .nf-top-card:not(.nf-top-card-limited)
  .nf-top-tagline {
    grid-area:tagline;
    margin:0 !important;
    padding:9px 20px 0 !important;
    color:#976400 !important;
    font-size:17px !important;
    font-weight:950 !important;
    line-height:1.2 !important;
    letter-spacing:.07em !important;
    text-align:left !important;
  }

  .nf-top-card:not(.nf-top-card-limited)
  .nf-top-price {
    grid-area:price;
    margin:0 !important;
    padding:12px 20px 21px !important;
    color:#17120E !important;
    font-size:20px !important;
    font-weight:900 !important;
    line-height:1.25 !important;
    text-align:left !important;
  }

  /* Limited Flavor */
  .nf-top-card-limited,
  .nf-top-card-limited:hover,
  .nf-top-card-limited.selected {
    grid-template-areas:
      "image"
      "name"
      "tagline"
      "copy"
      "price";
    border:3px solid #D69A00 !important;
    background:
      linear-gradient(
        145deg,
        #FFF8D6 0%,
        #FFD53D 100%
      ) !important;
  }

  .nf-top-card-limited .nf-top-image-shell {
    grid-area:image;
    position:relative;
    width:100%;
    aspect-ratio:4 / 3;
    margin:0 !important;
    padding:14px !important;
    overflow:hidden;
    border-bottom:1px solid rgba(197,139,0,.20);
    background:#FFFFFF;
  }

  .nf-top-card-limited .nf-top-image-shell img {
    width:100% !important;
    height:100% !important;
    max-height:none !important;
    aspect-ratio:auto !important;
    object-fit:contain !important;
    border-radius:20px !important;
    background:#FFFFFF;
  }

  .nf-top-card-limited .nf-top-limited-badge,
  .nf-top-card-limited:hover .nf-top-limited-badge,
  .nf-top-card-limited.selected .nf-top-limited-badge {
    top:14px !important;
    left:14px !important;
    right:auto !important;
    transform:none !important;
    padding:9px 15px !important;
    animation:none !important;
    font-size:12px !important;
    box-shadow:0 6px 16px rgba(102,12,16,.25) !important;
  }

  .nf-top-card-limited .nf-top-name {
    grid-area:name;
    margin:0 !important;
    padding:19px 20px 0 !important;
    color:#17120E !important;
    font-size:32px !important;
    font-weight:950 !important;
    line-height:1.05 !important;
    letter-spacing:-.025em !important;
    text-align:left !important;
  }

  .nf-top-card-limited .nf-top-tagline {
    grid-area:tagline;
    margin:0 !important;
    padding:9px 20px 0 !important;
    color:#976400 !important;
    font-size:17px !important;
    font-weight:950 !important;
    line-height:1.2 !important;
    letter-spacing:.07em !important;
    text-align:left !important;
  }

  .nf-top-card-limited .nf-top-limited-copy {
    grid-area:copy;
    gap:9px !important;
    margin:15px 18px 0 !important;
    padding:14px 15px !important;
    border:2px solid rgba(190,31,37,.82) !important;
    border-radius:18px !important;
    background:rgba(255,255,255,.86) !important;
    box-shadow:none !important;
  }

  .nf-top-card-limited .nf-top-limited-message,
  .nf-top-card-limited .nf-top-limited-message > span {
    font-size:16px !important;
    line-height:1.3 !important;
  }

  .nf-top-card-limited .nf-top-limited-size-label {
    font-size:13px !important;
    line-height:1.2 !important;
  }

  .nf-top-card-limited .nf-top-limited-countdown {
    padding-top:9px !important;
  }

  .nf-top-card-limited .nf-top-limited-count-label,
  .nf-top-card-limited .nf-top-limited-count-unit {
    font-size:13px !important;
  }

  .nf-top-card-limited .nf-top-limited-count-number {
    font-size:48px !important;
  }

  .nf-top-card-limited .nf-top-price {
    grid-area:price;
    margin:0 !important;
    padding:14px 20px 22px !important;
    color:#17120E !important;
    font-size:20px !important;
    font-weight:900 !important;
    line-height:1.25 !important;
    text-align:left !important;
  }

  /*
    When this shopper has every available jar in their own cart,
    use a compact status badge instead of covering the product image.
  */
  .nf-top-sold-out-overlay.cart-limit {
    inset:auto 14px 14px 14px !important;
    display:flex !important;
    min-height:0 !important;
    height:auto !important;
    padding:11px 14px !important;
    border:1px solid rgba(255,255,255,.72) !important;
    border-radius:16px !important;
    background:rgba(22,62,84,.94) !important;
    box-shadow:0 7px 18px rgba(22,62,84,.22) !important;
    backdrop-filter:blur(6px);
    -webkit-backdrop-filter:blur(6px);
  }

  .nf-top-sold-out-overlay.cart-limit strong {
    font-family:inherit !important;
    font-size:16px !important;
    font-weight:900 !important;
    line-height:1.2 !important;
    letter-spacing:0 !important;
  }

  .nf-top-sold-out-overlay.cart-limit span {
    font-size:13px !important;
    font-weight:800 !important;
    line-height:1.2 !important;
  }
}



/* MOBILE FLAVOR CARDS — COMPLETE UNCROPPED IMAGES */
@media (max-width:760px) {
  .nf-pick-card {
    display:grid !important;
    grid-template-rows:auto auto !important;
    width:100% !important;
    overflow:hidden !important;
  }

  /*
    Replace the old short fixed-height image window with a properly
    proportioned product stage so the complete jar and ingredients show.
  */
  .nf-pick-card .nf-pick-image-wrap {
    position:relative !important;
    width:100% !important;
    height:auto !important;
    min-height:0 !important;
    aspect-ratio:4 / 3 !important;
    display:grid !important;
    place-items:center !important;
    padding:16px !important;
    overflow:hidden !important;
    background:
      radial-gradient(
        circle at 50% 52%,
        rgba(247,196,28,.08),
        transparent 48%
      ),
      #FFFFFF !important;
    border-bottom:1px solid #DCE9F1 !important;
  }

  .nf-pick-card .nf-pick-image {
    display:block !important;
    width:100% !important;
    height:100% !important;
    max-width:100% !important;
    max-height:100% !important;
    aspect-ratio:auto !important;
    object-fit:contain !important;
    object-position:center center !important;
    padding:0 !important;
    transform:none !important;
  }

  .nf-pick-card .nf-pick-placeholder {
    width:min(58%,220px) !important;
    height:auto !important;
    aspect-ratio:1 / 1 !important;
  }

  .nf-pick-card .nf-pick-body {
    min-height:0 !important;
    padding:19px 18px 18px !important;
  }

  .nf-pick-card .nf-pick-name {
    min-height:0 !important;
    font-size:25px !important;
    line-height:1.12 !important;
    letter-spacing:-.015em !important;
  }

  .nf-pick-card .nf-pick-stock {
    min-height:0 !important;
    margin:14px 0 13px !important;
    padding:11px 13px !important;
    border:1px solid #CFE2EE !important;
    border-radius:13px !important;
    background:#F3F9FC !important;
    font-size:16px !important;
    line-height:1.25 !important;
    font-weight:800 !important;
  }

  .nf-pick-card .nf-pick-add {
    min-height:54px !important;
    padding:14px 12px !important;
    border-radius:14px !important;
    font-size:18px !important;
  }
}


/* MOBILE READABILITY STANDARD + CART TRAY REBUILD */
@media (max-width:760px) {
  html {
    -webkit-text-size-adjust:100%;
    text-size-adjust:100%;
  }

  .nf {
    font-size:16px;
  }

  /*
    Mobile body-copy floor.

    Decorative eyebrows, badges, icons, headings, product names,
    prices and large totals keep their own intentional sizing.
  */
  .nf :where(
    p,
    li,
    label,
    input,
    select,
    textarea,
    option,
    .btn,
    .nf-section-note,
    .nf-modern-subtitle,
    .nf-modern-trust-copy,
    .nf-promo-text,
    .nf-pick-stock,
    .nf-nonbundle-note,
    .nf-bundle-copy p,
    .nf-bundle-progress,
    .nf-fulfillment-intro,
    .nf-continue-help span,
    .nf-club-plan-contents,
    .nf-club-choice span,
    .nf-club-preference-note,
    .nf-help-option span,
    .nf-help-card p,
    .nf-find-card p,
    .nf-difference-section p,
    .nf-story-family-statement,
    .pol p,
    .pol li,
    .nf-admin-save-status,
    .nf-admin-spun-lock-note,
    .nf-admin-spun-blocked-help
  ) {
    font-size:16px !important;
    line-height:1.55 !important;
  }

  .nf input,
  .nf select,
  .nf textarea {
    min-height:48px;
  }

  .nf textarea {
    min-height:112px;
  }

  .nf .btn {
    min-height:48px;
    line-height:1.25 !important;
  }

  /*
    Admin mobile readability and iPhone input-zoom protection.
  */
  .nf [class*="nf-admin"] :where(
    p,
    label,
    input,
    select,
    textarea,
    button
  ) {
    font-size:16px !important;
    line-height:1.45 !important;
  }

  .nf .nf-admin-flavor-card button {
    font-size:16px !important;
  }

  .nf .nf-admin-flavor-card input,
  .nf .nf-admin-flavor-card select,
  .nf .nf-admin-flavor-card textarea {
    font-size:16px !important;
  }

  /*
    Blue order tray: readable structure instead of tiny compressed copy.
  */
  .nf-cart-tray {
    font-size:16px !important;
  }

  .nf-cart-tray .nf-cart-summary {
    grid-template-columns:
      minmax(0,1fr)
      minmax(156px,180px) !important;
    align-items:end !important;
    gap:15px 16px !important;
    padding:
      16px
      16px
      calc(16px + env(safe-area-inset-bottom)) !important;
  }

  .nf-cart-bundle-rail {
    grid-column:1 / -1 !important;
    width:100% !important;
    grid-template-columns:
      minmax(0,1fr)
      minmax(82px,auto) !important;
    align-items:center !important;
    gap:13px !important;
    padding:11px 0 15px !important;
    border-right:0 !important;
    border-bottom:1px solid rgba(255,255,255,.32) !important;
  }

  .nf-cart-bundle-rail-heading {
    font-size:16px !important;
    line-height:1.25 !important;
    letter-spacing:.055em !important;
  }

  .nf-cart-bundle-rail-status {
    gap:5px !important;
  }

  .nf-cart-bundle-rail-status strong {
    font-size:18px !important;
    line-height:1.2 !important;
  }

  .nf-cart-bundle-rail-status span {
    display:block !important;
    max-width:none !important;
    overflow:visible !important;
    white-space:normal !important;
    text-overflow:clip !important;
    font-size:16px !important;
    line-height:1.3 !important;
  }

  .nf-cart-bundle-rail-jars {
    gap:6px !important;
  }

  .nf-cart-bundle-rail-jar {
    flex-basis:62px !important;
  }

  .nf-cart-bundle-rail-jar svg {
    width:56px !important;
    height:56px !important;
  }

  .nf-cart-bundle-rail-jar > span {
    max-width:62px !important;
    font-size:16px !important;
    line-height:1.15 !important;
  }

  /*
    Merchandise subtotal and order-total copy.
  */
  .nf-cart-summary
  > div:not(.nf-cart-bundle-rail) {
    min-width:0 !important;
    font-size:16px !important;
    line-height:1.35 !important;
  }

  .nf-cart-summary
  > div:not(.nf-cart-bundle-rail)
  :where(span,strong,b) {
    font-size:16px !important;
    line-height:1.35 !important;
  }

  .nf-cart-summary .num {
    font-size:40px !important;
    line-height:.95 !important;
  }

  /*
    Continue button: give it a real column and prevent clipping.
  */
  .nf-cart-summary > .btn {
    grid-column:2 !important;
    width:100% !important;
    min-width:0 !important;
    min-height:58px !important;
    align-self:end !important;
    justify-content:center !important;
    padding:15px 16px !important;
    border-radius:17px !important;
    font-size:18px !important;
    font-weight:900 !important;
    line-height:1.15 !important;
    text-align:center !important;
    white-space:nowrap !important;
  }
}

/*
  Extra-narrow phones: place Continue beneath the total instead of
  compressing either area.
*/
@media (max-width:390px) {
  .nf-cart-tray .nf-cart-summary {
    grid-template-columns:1fr !important;
  }

  .nf-cart-summary > .btn {
    grid-column:1 !important;
    width:100% !important;
  }
}


/* MOBILE CART — FULL-WIDTH CONTINUE ACTION */
@media (max-width:760px) {
  /*
    Use one intentional vertical flow:
    bundle progress, totals, then the primary action.
  */
  .nf-cart-tray .nf-cart-summary {
    display:grid !important;
    grid-template-columns:1fr !important;
    align-items:stretch !important;
    gap:15px !important;
  }

  .nf-cart-tray .nf-cart-bundle-rail {
    grid-column:1 !important;
    grid-row:auto !important;
  }

  .nf-cart-tray .nf-cart-totals {
    grid-column:1 !important;
    grid-row:auto !important;
    width:100% !important;
    min-width:0 !important;
    padding-top:1px !important;
    font-size:18px !important;
    line-height:1.4 !important;
  }

  .nf-cart-tray .nf-cart-totals span {
    display:block !important;
    margin-top:7px !important;
    font-size:16px !important;
    line-height:1.25 !important;
    letter-spacing:.09em !important;
  }

  .nf-cart-tray .nf-cart-totals strong,
  .nf-cart-tray .nf-cart-totals .num {
    display:block !important;
    margin-top:3px !important;
    font-size:42px !important;
    line-height:1 !important;
  }

  /*
    Explicitly remove the older 47% mobile maximum.
  */
  .nf-cart-tray .nf-cart-summary > .btn {
    grid-column:1 !important;
    grid-row:auto !important;
    display:flex !important;
    align-items:center !important;
    justify-content:center !important;
    width:100% !important;
    max-width:none !important;
    min-width:0 !important;
    min-height:62px !important;
    margin:0 !important;
    padding:16px 20px !important;
    border-radius:17px !important;
    font-size:20px !important;
    font-weight:900 !important;
    line-height:1.15 !important;
    text-align:center !important;
    white-space:normal !important;
  }
}


/* FLOATING TEXT US + RESPONSIVE BOTTOM DOCK */

.nf-universal-dock,
.nf-universal-dock-inner {
  overflow:visible !important;
}

.nf-universal-dock-inner {
  position:relative;
}

.nf-text-us-fab {
  position:absolute;
  right:0;
  bottom:calc(100% + 4px);
  z-index:15;

  display:inline-flex;
  align-items:center;
  justify-content:center;
  gap:8px;

  min-height:48px;
  padding:11px 18px;

  border:2px solid #F2B400;
  border-radius:999px;

  background:#FFFFFF;
  color:#2F2117;

  font-size:14px;
  font-weight:900;
  line-height:1;
  text-decoration:none;
  white-space:nowrap;

  box-shadow:
    0 12px 30px rgba(51,35,20,.16),
    0 3px 8px rgba(51,35,20,.08);

  transition:
    transform .18s ease,
    box-shadow .18s ease,
    background .18s ease;
}

.nf-text-us-fab:hover {
  transform:translateY(-2px);
  background:#FFFDF5;
  box-shadow:
    0 15px 34px rgba(51,35,20,.20),
    0 4px 10px rgba(51,35,20,.10);
}

.nf-text-us-fab svg {
  flex:0 0 auto;
}


/* Tablet / smaller laptop */
@media (max-width:900px) {
  .nf-universal-dock-inner {
    gap:7px !important;
    padding-left:10px !important;
    padding-right:10px !important;
  }

  .nf-site-search {
    min-width:0 !important;
    flex:1 1 auto !important;
  }

  .nf-site-search-row {
    min-width:0 !important;
  }

  .nf-site-search-row input {
    min-width:0 !important;
    width:100% !important;
    font-size:14px !important;
  }

  .nf-text-us-fab {
    right:10px;
  }
}


/* Phones */
@media (max-width:600px) {
  .nf-universal-dock-inner {
    width:100% !important;
    max-width:none !important;
    gap:6px !important;
    padding:7px 8px !important;
  }

  .nf-dock-social,
  .nf-dock-cart-reopen {
    width:38px !important;
    height:38px !important;
    flex:0 0 38px !important;
  }

  .nf-site-search {
    flex:1 1 0 !important;
    min-width:0 !important;
  }

  .nf-site-search-row {
    display:flex !important;
    width:100% !important;
    min-width:0 !important;
    gap:5px !important;
  }

  .nf-site-search-row input {
    height:42px !important;
    min-width:0 !important;
    padding:0 11px !important;
    font-size:13px !important;
  }

  .nf-site-search-submit {
    height:42px !important;
    flex:0 0 auto !important;
    padding:0 10px !important;
    font-size:12px !important;
  }

  .nf-text-us-fab {
    right:10px;
    bottom:calc(100% + 4px);
    min-height:44px;
    padding:9px 14px;
    font-size:13px;
  }

  .nf-text-us-fab svg {
    width:17px;
    height:17px;
  }
}


/* Narrow phones: keep shopping controls usable.
   Social links remain accessible elsewhere on the site. */
@media (max-width:480px) {
  .nf-universal-dock .nf-dock-social {
    display:none !important;
  }

  .nf-dock-cart-reopen {
    width:40px !important;
    height:40px !important;
    flex-basis:40px !important;
  }

  .nf-site-search-row input {
    font-size:12.5px !important;
    padding-left:10px !important;
    padding-right:8px !important;
  }

  .nf-site-search-submit {
    padding:0 9px !important;
    font-size:11.5px !important;
  }
}


/* ICON-ONLY FLOATING TEXT BUTTON */
.nf-text-us-fab {
  width:48px !important;
  height:48px !important;
  min-height:48px !important;
  padding:0 !important;
  gap:0 !important;
  border-radius:50% !important;
}

@media (max-width:600px) {
  .nf-text-us-fab {
    width:44px !important;
    height:44px !important;
    min-height:44px !important;
    padding:0 !important;
  }
}

/* TOP PICKS — UNIFIED FEATURED COLLECTION */

.nf-top-grid {
  display:grid !important;
  grid-template-columns:repeat(4,minmax(0,1fr)) !important;
  gap:18px !important;
  align-items:stretch !important;
  margin-top:18px !important;
}

/* All Top Picks now use one consistent card silhouette. */
.nf-top-card,
.nf-top-card-limited,
.nf-top-card:not(.nf-top-card-limited) {
  position:relative !important;
  isolation:isolate;
  display:flex !important;
  flex-direction:column !important;
  align-self:stretch !important;
  width:100% !important;
  height:100% !important;
  min-height:520px !important;
  margin:0 !important;
  padding:18px !important;

  border:1px solid #E7D8B0 !important;
  border-radius:20px !important;

  background:
    linear-gradient(180deg,#FFFDF7 0%,#FFF8E8 100%) !important;

  box-shadow:
    0 12px 28px rgba(74,51,19,.09),
    0 2px 6px rgba(74,51,19,.05) !important;

  overflow:visible !important;

  transition:
    transform .18s ease,
    box-shadow .18s ease,
    border-color .18s ease !important;
}

.nf-top-card:hover:not(:disabled) {
  transform:translateY(-4px) !important;
  border-color:#E3B72A !important;
  box-shadow:
    0 18px 36px rgba(74,51,19,.13),
    0 4px 10px rgba(74,51,19,.06) !important;
}

/* Remove the strong honeycomb texture that currently makes the
   regular cards feel visually separate from the Limited card. */
.nf-top-card:not(.nf-top-card-limited)::before {
  opacity:.045 !important;
}

/* Limited flavor = same card, just with a deliberate red accent. */
.nf-top-card-limited,
.nf-top-card-limited:hover,
.nf-top-card-limited.selected {
  border:2px solid #D63A3A !important;
  background:
    linear-gradient(180deg,#FFFDF8 0%,#FFF5E4 100%) !important;
  padding:18px !important;
}

.nf-top-card-limited .nf-top-limited-badge,
.nf-top-card-limited:hover .nf-top-limited-badge,
.nf-top-card-limited.selected .nf-top-limited-badge {
  position:absolute !important;
  top:12px !important;
  left:12px !important;
  right:auto !important;
  transform:none !important;
  z-index:10;

  padding:7px 12px !important;
  border:2px solid #FFF !important;
  border-radius:999px !important;

  background:#C9272D !important;
  color:#FFF !important;

  font-size:10px !important;
  font-weight:950 !important;
  letter-spacing:.09em !important;

  box-shadow:0 5px 14px rgba(111,16,20,.18) !important;
  animation:none !important;
}

/* Consistent product names */
.nf-top-name,
.nf-top-name-above,
.nf-top-card-limited .nf-top-name,
.nf-top-card:not(.nf-top-card-limited) .nf-top-name-above {
  order:1 !important;
  min-height:52px !important;
  display:flex !important;
  align-items:center !important;
  justify-content:center !important;

  margin:0 0 10px !important;

  color:#17120E !important;
  font-size:clamp(22px,1.6vw,28px) !important;
  font-weight:950 !important;
  line-height:1.02 !important;
  letter-spacing:-.015em !important;
  text-align:center !important;
}

/* Leave room for the limited badge without making the whole card taller. */
.nf-top-card-limited .nf-top-name {
  margin-top:28px !important;
}

/* Selected size pricing gets its own clean line. */
.nf-top-selected-price {
  order:2;
  margin:0 0 12px;
  color:#8D6932;
  font-size:13px;
  font-weight:700;
  line-height:1.2;
  text-align:center;
}

.nf-top-selected-price strong {
  color:#2E2116;
  font-size:14px;
  font-weight:950;
}

/* Every card gets the exact same image footprint. */
.nf-top-image-shell,
.nf-top-card:not(.nf-top-card-limited) .nf-top-image-shell {
  order:3 !important;
  width:100% !important;
  height:270px !important;
  min-height:270px !important;
  flex:0 0 270px !important;

  display:grid !important;
  place-items:center !important;

  margin:0 !important;
  padding:12px !important;

  overflow:hidden !important;
  border:1px solid #EEE6D8 !important;
  border-radius:16px !important;
  background:#FFF !important;
}

.nf-top-image-shell > img,
.nf-top-card:not(.nf-top-card-limited) img {
  width:100% !important;
  height:100% !important;
  max-height:none !important;
  aspect-ratio:auto !important;
  object-fit:contain !important;
}

/* Make sold-out messaging readable but not overpower the entire card. */
.nf-top-sold-out-overlay {
  padding:16px !important;
  border-radius:15px !important;
  background:rgba(18,46,63,.91) !important;
}

.nf-top-sold-out-overlay strong {
  padding:9px 14px !important;
  border-width:2px !important;
  font-size:22px !important;
  letter-spacing:.055em !important;
}

.nf-top-sold-out-overlay > span {
  max-width:190px !important;
  padding:6px 10px !important;
  font-size:12px !important;
}

/* Tagline is now a quiet supporting detail instead of another headline. */
.nf-top-tagline,
.nf-top-card:not(.nf-top-card-limited) .nf-top-tagline,
.nf-top-card-limited .nf-top-tagline {
  order:4 !important;

  margin:13px 0 0 !important;

  color:#946400 !important;
  font-size:12px !important;
  font-weight:900 !important;
  line-height:1.25 !important;
  letter-spacing:.08em !important;
  text-align:center !important;
  text-transform:uppercase !important;
}

/* Compact the Limited Flavor urgency block dramatically. */
.nf-top-card-limited .nf-top-limited-copy {
  order:5 !important;
  margin:12px 0 0 !important;
  padding:11px 12px !important;

  border:1px solid #E9C8C1 !important;
  border-radius:14px !important;

  background:#FFF8F4 !important;
}

.nf-top-limited-message,
.nf-top-card-limited .nf-top-limited-message,
.nf-top-limited-message > span {
  display:block !important;
  margin:0 !important;

  color:#55360A !important;
  font-size:12px !important;
  font-weight:800 !important;
  line-height:1.35 !important;
  text-align:center !important;
}

.nf-top-limited-message b {
  font-size:13px !important;
}

.nf-top-limited-size-label {
  margin-top:7px !important;

  color:#A22D31 !important;
  font-size:10px !important;
  font-weight:950 !important;
  letter-spacing:.08em !important;
}

/* Countdown becomes one compact horizontal row. */
.nf-top-limited-countdown {
  display:flex !important;
  align-items:baseline !important;
  justify-content:center !important;
  gap:6px !important;

  margin-top:7px !important;
  padding-top:7px !important;

  border-top:1px solid #EBD7CE !important;
}

.nf-top-limited-count-label,
.nf-top-limited-count-unit {
  max-width:none !important;
  color:#A72228 !important;
  font-size:10px !important;
  font-weight:950 !important;
  line-height:1 !important;
}

.nf-top-limited-count-number {
  color:#C9272D !important;
  font-size:30px !important;
  font-weight:950 !important;
  line-height:.9 !important;
}

/* Inventory status sits consistently at the bottom of every card. */
.nf-top-price,
.nf-top-card-limited .nf-top-price,
.nf-top-card:not(.nf-top-card-limited) .nf-top-price {
  order:6 !important;
  margin-top:auto !important;
  padding-top:14px !important;

  color:#173C52 !important;
  font-size:13px !important;
  font-weight:900 !important;
  line-height:1.3 !important;
  text-align:center !important;
}

/* Tablet */
@media (max-width:1050px) {
  .nf-top-grid {
    grid-template-columns:repeat(2,minmax(0,1fr)) !important;
    gap:16px !important;
  }

  .nf-top-card,
  .nf-top-card-limited,
  .nf-top-card:not(.nf-top-card-limited) {
    min-height:500px !important;
  }
}

/* Mobile */
@media (max-width:620px) {
  .nf-top-grid {
    grid-template-columns:1fr !important;
    gap:14px !important;
  }

  .nf-top-card,
  .nf-top-card-limited,
  .nf-top-card:not(.nf-top-card-limited) {
    min-height:0 !important;
    padding:15px !important;
    border-radius:18px !important;
  }

  .nf-top-card-limited,
  .nf-top-card-limited:hover,
  .nf-top-card-limited.selected {
    padding:15px !important;
  }

  .nf-top-image-shell,
  .nf-top-card:not(.nf-top-card-limited) .nf-top-image-shell {
    height:245px !important;
    min-height:245px !important;
    flex-basis:245px !important;
  }

  .nf-top-name,
  .nf-top-name-above,
  .nf-top-card-limited .nf-top-name,
  .nf-top-card:not(.nf-top-card-limited) .nf-top-name-above {
    min-height:0 !important;
    font-size:23px !important;
  }
}

/* TOP PICKS — IMAGE + READABILITY REFINEMENT */

/* Remove the framed / shadowed image-box appearance. */
.nf-top-image-shell,
.nf-top-card:not(.nf-top-card-limited) .nf-top-image-shell {
  width:100% !important;
  height:auto !important;
  min-height:0 !important;
  flex:0 0 auto !important;
  aspect-ratio:1 / 1 !important;

  margin:0 !important;
  padding:0 !important;

  border:0 !important;
  outline:0 !important;
  border-radius:14px !important;

  background:transparent !important;
  box-shadow:none !important;

  display:grid !important;
  place-items:center !important;
  overflow:hidden !important;
}

/* Let the artwork use the full available area without cropping. */
.nf-top-image-shell > img,
.nf-top-card:not(.nf-top-card-limited) img,
.nf-top-card-limited img {
  display:block !important;
  width:100% !important;
  height:100% !important;
  max-width:100% !important;
  max-height:none !important;

  object-fit:contain !important;
  object-position:center !important;

  border:0 !important;
  outline:0 !important;
  border-radius:0 !important;

  background:transparent !important;
  box-shadow:none !important;
  filter:none !important;
}

/* ---------------------------------------------------------
   READABILITY
   Supporting text throughout the cards is now at least 16px.
   Product names remain larger for hierarchy.
   --------------------------------------------------------- */

.nf-top-selected-price {
  font-size:16px !important;
  line-height:1.35 !important;
}

.nf-top-selected-price strong {
  font-size:16px !important;
}

.nf-top-tagline,
.nf-top-card:not(.nf-top-card-limited) .nf-top-tagline,
.nf-top-card-limited .nf-top-tagline {
  font-size:16px !important;
  line-height:1.35 !important;
}

.nf-top-price,
.nf-top-card:not(.nf-top-card-limited) .nf-top-price,
.nf-top-card-limited .nf-top-price {
  font-size:16px !important;
  line-height:1.4 !important;
}

.nf-top-limited-message,
.nf-top-card-limited .nf-top-limited-message,
.nf-top-limited-message > span,
.nf-top-limited-message b {
  font-size:16px !important;
  line-height:1.4 !important;
}

.nf-top-limited-size-label {
  font-size:16px !important;
  line-height:1.25 !important;
}

.nf-top-limited-count-label,
.nf-top-limited-count-unit {
  font-size:16px !important;
  line-height:1.1 !important;
}

.nf-top-limited-count-number {
  font-size:38px !important;
}

/* Keep product names clearly above the supporting information. */
.nf-top-name,
.nf-top-name-above,
.nf-top-card-limited .nf-top-name,
.nf-top-card:not(.nf-top-card-limited) .nf-top-name-above {
  font-size:clamp(25px,1.65vw,30px) !important;
  line-height:1.1 !important;
}

/* Limited badge stays compact, but readable. */
.nf-top-card-limited .nf-top-limited-badge,
.nf-top-card-limited:hover .nf-top-limited-badge,
.nf-top-card-limited.selected .nf-top-limited-badge {
  font-size:13px !important;
  line-height:1.15 !important;
}


/* TABLET */
@media (max-width:900px) {
  .nf-top-image-shell,
  .nf-top-card:not(.nf-top-card-limited) .nf-top-image-shell {
    width:100% !important;
    height:auto !important;
    aspect-ratio:1 / 1 !important;
  }

  .nf-top-image-shell > img,
  .nf-top-card:not(.nf-top-card-limited) img,
  .nf-top-card-limited img {
    width:100% !important;
    height:100% !important;
    object-fit:contain !important;
  }
}


/* MOBILE — prevent all image cropping */
@media (max-width:620px) {
  .nf-top-image-shell,
  .nf-top-card:not(.nf-top-card-limited) .nf-top-image-shell {
    width:100% !important;
    height:auto !important;
    min-height:0 !important;
    flex-basis:auto !important;

    aspect-ratio:1 / 1 !important;

    padding:0 !important;
    border:0 !important;
    box-shadow:none !important;
    overflow:hidden !important;
  }

  .nf-top-image-shell > img,
  .nf-top-card:not(.nf-top-card-limited) img,
  .nf-top-card-limited img {
    width:100% !important;
    height:100% !important;
    max-height:none !important;

    object-fit:contain !important;
    object-position:center !important;

    box-shadow:none !important;
    filter:none !important;
  }

  .nf-top-name,
  .nf-top-name-above,
  .nf-top-card-limited .nf-top-name,
  .nf-top-card:not(.nf-top-card-limited) .nf-top-name-above {
    font-size:25px !important;
  }

  .nf-top-selected-price,
  .nf-top-selected-price strong,
  .nf-top-tagline,
  .nf-top-price,
  .nf-top-limited-message,
  .nf-top-limited-message > span,
  .nf-top-limited-message b,
  .nf-top-limited-size-label,
  .nf-top-limited-count-label,
  .nf-top-limited-count-unit {
    font-size:16px !important;
  }
}

/* PICK YOUR FLAVORS — IMAGE + READABILITY REFINEMENT */

/* Remove the floating/drop-shadow image treatment */
.nf-pick-image-wrap {
  width:100% !important;
  height:auto !important;
  min-height:0 !important;
  flex:0 0 auto !important;
  aspect-ratio:1 / 1 !important;

  padding:0 !important;
  border-bottom:1px solid #DFEAF0 !important;

  background:#FFFFFF !important;
  box-shadow:none !important;

  display:grid !important;
  place-items:center !important;
  overflow:hidden !important;
}

/* Fill the image area while always preserving the complete artwork */
.nf-pick-image {
  display:block !important;

  width:100% !important;
  height:100% !important;
  max-width:100% !important;
  max-height:none !important;

  padding:0 !important;
  margin:0 !important;

  object-fit:contain !important;
  object-position:center !important;

  filter:none !important;
  box-shadow:none !important;

  transform:none !important;
}

.nf-pick-card:hover .nf-pick-image {
  transform:none !important;
  filter:none !important;
}

/* ---------------------------------------------------------
   READABILITY — 16px minimum for shopping information
   --------------------------------------------------------- */

.nf-pick-name {
  min-height:0 !important;
  font-size:18px !important;
  line-height:1.3 !important;
}

/* Selected jar size + price */
.nf-pick-body [aria-label*="selected jar size pricing"] {
  font-size:16px !important;
  line-height:1.4 !important;
}

.nf-pick-body [aria-label*="selected jar size pricing"] strong {
  font-size:16px !important;
}

/* Covers low-stock / supporting text added inside card body */
.nf-pick-body > div:not(.nf-pick-name):not(.nf-pick-stock):not(.nf-pick-controls) {
  font-size:16px !important;
  line-height:1.4 !important;
}

/* Inventory box */
.nf-pick-stock {
  min-height:44px !important;
  margin:9px 0 13px !important;
  padding:9px 11px !important;

  font-size:16px !important;
  line-height:1.35 !important;
}

/* Add button */
.nf-pick-add {
  min-height:48px !important;
  font-size:16px !important;
  line-height:1.2 !important;
}

/* Quantity selector */
.nf-pick-qty {
  font-size:18px !important;
}

/* Selected item badge */
.nf-pick-selected-badge {
  font-size:12px !important;
  line-height:1.1 !important;
}


/* TABLET */
@media (max-width:980px) {
  .nf-pick-image-wrap {
    height:auto !important;
    aspect-ratio:1 / 1 !important;
  }

  .nf-pick-image {
    width:100% !important;
    height:100% !important;
    object-fit:contain !important;
  }
}


/* MOBILE — prevent any product artwork from being cropped */
@media (max-width:680px) {
  .nf-pick-image-wrap {
    width:100% !important;
    height:auto !important;
    min-height:0 !important;
    aspect-ratio:1 / 1 !important;

    padding:0 !important;
    overflow:hidden !important;
  }

  .nf-pick-image {
    width:100% !important;
    height:100% !important;
    max-height:none !important;

    padding:0 !important;

    object-fit:contain !important;
    object-position:center !important;

    filter:none !important;
  }

  .nf-pick-body {
    padding:15px 13px 14px !important;
  }

  .nf-pick-name {
    min-height:0 !important;
    font-size:18px !important;
  }

  .nf-pick-stock,
  .nf-pick-add,
  .nf-pick-body [aria-label*="selected jar size pricing"],
  .nf-pick-body [aria-label*="selected jar size pricing"] strong,
  .nf-pick-body > div:not(.nf-pick-name):not(.nf-pick-stock):not(.nf-pick-controls) {
    font-size:16px !important;
  }
}


/* Extra-narrow phones: override the old fixed 145px image height */
@media (max-width:390px) {
  .nf-pick-image-wrap {
    height:auto !important;
    aspect-ratio:1 / 1 !important;
  }

  .nf-pick-image {
    object-fit:contain !important;
  }
}

/* CART TRAY — POLISHED CHECKOUT DOCK */

/* Main dock */
.nf-cart-tray {
  background:
    linear-gradient(135deg, #1698DC 0%, #249FDF 55%, #168ED0 100%) !important;
  border-top:1px solid rgba(255,255,255,.38) !important;
  box-shadow:0 -14px 34px rgba(14,68,100,.20) !important;
}

.nf-cart-tray-inner {
  width:min(100%,1440px) !important;
  margin:0 auto !important;
  padding:18px 24px 20px !important;
}

/* ---------------------------------------------------------
   HEADER
   --------------------------------------------------------- */
.nf-cart-tray-actions {
  display:flex !important;
  align-items:center !important;
  gap:12px !important;
  width:100% !important;
  margin-bottom:14px !important;
}

.nf-cart-tray-actions .nf-cart-tray-toggle {
  flex:1 1 auto !important;
  min-width:0 !important;

  display:flex !important;
  align-items:center !important;
  justify-content:space-between !important;
  gap:18px !important;

  padding:0 !important;
  border:0 !important;
  background:transparent !important;
  color:#FFF !important;
  box-shadow:none !important;
  text-align:left !important;
}

.nf-cart-tray-label {
  display:flex !important;
  align-items:center !important;
  gap:10px !important;

  color:#FFF !important;
  font-size:18px !important;
  font-weight:950 !important;
  line-height:1.2 !important;
  letter-spacing:.04em !important;
  text-transform:uppercase !important;
}

.nf-cart-tray-count {
  min-width:30px !important;
  height:30px !important;
  padding:0 8px !important;

  display:grid !important;
  place-items:center !important;

  border-radius:999px !important;
  background:#FFF2B4 !important;
  color:#173C52 !important;

  font-size:16px !important;
  font-weight:950 !important;
}

.nf-cart-tray-review-action {
  flex:0 0 auto !important;

  padding:9px 14px !important;
  border:1px solid rgba(255,255,255,.68) !important;
  border-radius:999px !important;

  background:rgba(255,255,255,.12) !important;
  color:#FFF !important;

  font-size:16px !important;
  font-weight:850 !important;
  line-height:1.2 !important;
  white-space:nowrap !important;
}

/* Close button: clean and obvious */
.nf-cart-tray-close {
  width:44px !important;
  height:44px !important;
  flex:0 0 44px !important;

  border:1px solid rgba(255,255,255,.72) !important;
  background:rgba(255,255,255,.12) !important;
  color:#FFF !important;

  font-size:25px !important;
}

.nf-cart-tray-close:hover {
  background:rgba(255,255,255,.22) !important;
}


/* ---------------------------------------------------------
   INDIVIDUAL CART ITEMS WHEN EXPANDED
   --------------------------------------------------------- */
.nf-cart-items {
  display:grid !important;
  grid-template-columns:repeat(auto-fit,minmax(240px,1fr)) !important;
  gap:10px !important;
  margin:0 0 14px !important;
  padding:14px !important;

  border:1px solid rgba(255,255,255,.30) !important;
  border-radius:16px !important;
  background:rgba(255,255,255,.10) !important;
}

.nf-cart-item {
  min-height:54px !important;
  padding:8px 10px !important;
  border-radius:12px !important;
  background:rgba(255,255,255,.10) !important;
}

.nf-cart-item-name,
.nf-cart-item-name strong,
.nf-cart-item-name small,
.nf-cart-item-qty {
  font-size:16px !important;
  line-height:1.3 !important;
}


/* ---------------------------------------------------------
   MAIN SUMMARY — 3 CLEAR AREAS
   --------------------------------------------------------- */
.nf-cart-tray .nf-cart-summary {
  display:grid !important;
  grid-template-columns:
    minmax(380px,1.45fr)
    minmax(250px,.7fr)
    minmax(190px,.45fr) !important;

  align-items:stretch !important;
  gap:16px !important;
  width:100% !important;
}

/* Bundle progress card */
.nf-cart-tray .nf-cart-bundle-rail {
  min-width:0 !important;
  margin:0 !important;
  padding:16px 18px !important;

  display:grid !important;
  grid-template-columns:minmax(0,1fr) auto !important;
  align-items:center !important;
  gap:18px !important;

  border:1px solid rgba(255,255,255,.34) !important;
  border-radius:16px !important;

  background:rgba(255,255,255,.11) !important;
}

.nf-cart-bundle-rail-copy {
  min-width:0 !important;
  display:grid !important;
  gap:7px !important;
}

.nf-cart-bundle-rail-heading {
  color:#FFF1AE !important;
  font-size:16px !important;
  font-weight:950 !important;
  line-height:1.25 !important;
  letter-spacing:.07em !important;
  text-transform:uppercase !important;
}

.nf-cart-bundle-rail-status {
  display:grid !important;
  gap:4px !important;
  color:#FFF !important;
}

.nf-cart-bundle-rail-status strong {
  color:#FFF !important;
  font-size:20px !important;
  font-weight:950 !important;
  line-height:1.15 !important;
}

.nf-cart-bundle-rail-status span {
  color:rgba(255,255,255,.92) !important;
  font-size:16px !important;
  font-weight:700 !important;
  line-height:1.35 !important;
}

.nf-cart-bundle-rail-jars {
  display:flex !important;
  align-items:center !important;
  justify-content:flex-end !important;
  gap:8px !important;
}

/* Make jar caption readable */
.nf-cart-bundle-rail-jar span {
  color:#FFF !important;
  font-size:16px !important;
  font-weight:850 !important;
}


/* ---------------------------------------------------------
   TOTALS CARD
   --------------------------------------------------------- */
.nf-cart-tray .nf-cart-totals {
  display:flex !important;
  flex-direction:column !important;
  justify-content:center !important;

  min-width:0 !important;
  margin:0 !important;
  padding:15px 18px !important;

  border:1px solid rgba(255,255,255,.34) !important;
  border-radius:16px !important;

  background:rgba(9,75,113,.18) !important;
  color:#FFF !important;
}

.nf-cart-totals > div {
  color:rgba(255,255,255,.92) !important;
  font-size:16px !important;
  font-weight:650 !important;
  line-height:1.4 !important;
}

.nf-cart-totals > span {
  margin-top:7px !important;

  color:#FFF1AE !important;
  font-size:16px !important;
  font-weight:900 !important;
  line-height:1.2 !important;
  letter-spacing:.07em !important;
  text-transform:uppercase !important;
}

.nf-cart-totals > strong {
  margin-top:2px !important;

  color:#FFF !important;
  font-size:38px !important;
  font-weight:950 !important;
  line-height:1 !important;
}


/* ---------------------------------------------------------
   PRIMARY ACTION
   --------------------------------------------------------- */
.nf-cart-tray .nf-guided-order-button {
  align-self:stretch !important;

  min-width:190px !important;
  min-height:100% !important;
  margin:0 !important;
  padding:15px 22px !important;

  border:2px solid #DDA900 !important;
  border-radius:16px !important;

  background:
    linear-gradient(145deg,#FFE050 0%,#FFC91D 100%) !important;

  color:#17120E !important;

  font-size:20px !important;
  font-weight:950 !important;
  line-height:1.15 !important;

  box-shadow:
    0 8px 18px rgba(89,57,0,.20),
    inset 0 1px 0 rgba(255,255,255,.65) !important;

  transition:
    transform .16s ease,
    box-shadow .16s ease !important;
}

.nf-cart-tray .nf-guided-order-button:hover:not(:disabled) {
  transform:translateY(-2px) !important;
  box-shadow:
    0 11px 22px rgba(89,57,0,.26),
    inset 0 1px 0 rgba(255,255,255,.65) !important;
}


/* ---------------------------------------------------------
   SAVINGS / WARNINGS
   --------------------------------------------------------- */
.nf-cart-savings,
.nf-cart-delivery-warning,
.nf-cart-delivery-warning-copy,
.nf-cart-delivery-warning-note {
  font-size:16px !important;
  line-height:1.4 !important;
}


/* =========================================================
   TABLET
   ========================================================= */
@media (max-width:980px) {
  .nf-cart-tray-inner {
    padding:15px 16px 17px !important;
  }

  .nf-cart-tray .nf-cart-summary {
    grid-template-columns:minmax(0,1fr) minmax(220px,.65fr) !important;
  }

  .nf-cart-tray .nf-guided-order-button {
    grid-column:1 / -1 !important;
    min-height:54px !important;
  }
}


/* =========================================================
   MOBILE
   ========================================================= */
@media (max-width:680px) {
  .nf-cart-tray {
    max-height:72vh !important;
    overflow-y:auto !important;
    overscroll-behavior:contain !important;
  }

  .nf-cart-tray-inner {
    padding:13px 12px 15px !important;
  }

  .nf-cart-tray-actions {
    gap:8px !important;
    margin-bottom:11px !important;
  }

  .nf-cart-tray-actions .nf-cart-tray-toggle {
    gap:8px !important;
  }

  .nf-cart-tray-label {
    font-size:16px !important;
    letter-spacing:.025em !important;
  }

  .nf-cart-tray-count {
    min-width:27px !important;
    height:27px !important;
    font-size:16px !important;
  }

  .nf-cart-tray-review-action {
    padding:8px 10px !important;
    font-size:16px !important;
  }

  .nf-cart-tray-close {
    width:40px !important;
    height:40px !important;
    flex-basis:40px !important;
  }

  .nf-cart-tray .nf-cart-summary {
    grid-template-columns:1fr !important;
    gap:10px !important;
  }

  .nf-cart-tray .nf-cart-bundle-rail {
    grid-template-columns:minmax(0,1fr) auto !important;
    gap:10px !important;
    padding:13px !important;
  }

  .nf-cart-bundle-rail-heading,
  .nf-cart-bundle-rail-status span,
  .nf-cart-bundle-rail-jar span,
  .nf-cart-totals > div,
  .nf-cart-totals > span {
    font-size:16px !important;
  }

  .nf-cart-bundle-rail-status strong {
    font-size:18px !important;
  }

  .nf-cart-tray .nf-cart-totals {
    padding:13px 14px !important;
  }

  .nf-cart-totals > strong {
    font-size:32px !important;
  }

  .nf-cart-tray .nf-guided-order-button {
    grid-column:auto !important;
    min-width:0 !important;
    min-height:52px !important;
    font-size:18px !important;
  }

  .nf-cart-items {
    grid-template-columns:1fr !important;
    padding:10px !important;
  }
}


/* Very narrow phones:
   stack the header cleanly instead of squeezing controls. */
@media (max-width:460px) {
  .nf-cart-tray-actions {
    display:grid !important;
    grid-template-columns:minmax(0,1fr) auto !important;
  }

  .nf-cart-tray-actions .nf-cart-tray-toggle {
    display:grid !important;
    grid-template-columns:1fr !important;
    gap:7px !important;
  }

  .nf-cart-tray-review-action {
    justify-self:start !important;
  }

  .nf-cart-tray-close {
    grid-column:2 !important;
    grid-row:1 / span 2 !important;
    align-self:center !important;
  }

  .nf-cart-tray .nf-cart-bundle-rail {
    grid-template-columns:1fr !important;
  }

  .nf-cart-bundle-rail-jars {
    justify-content:flex-start !important;
  }
}

/* CART TRAY — FINAL CTA + BUNDLE ICON POLISH */

@media (min-width:981px) {
  .nf-cart-tray .nf-cart-summary {
    grid-template-columns:
      minmax(380px,1.5fr)
      minmax(250px,.72fr)
      170px !important;
    align-items:center !important;
  }

  .nf-cart-tray .nf-guided-order-button {
    width:170px !important;
    min-width:170px !important;
    max-width:170px !important;
    min-height:58px !important;
    height:58px !important;

    align-self:center !important;
    justify-self:end !important;

    padding:10px 18px !important;
    border-radius:14px !important;

    font-size:16px !important;
    line-height:1.1 !important;
  }
}

.nf-cart-bundle-rail-jar > span {
  font-size:16px !important;
  font-weight:900 !important;
  line-height:1.1 !important;
  letter-spacing:.03em !important;
  text-transform:none !important;
}

/* Completed bundle = icon only */
.nf-cart-bundle-rail-jar.is-complete > span {
  display:none !important;
}

@media (max-width:980px) {
  .nf-cart-tray .nf-guided-order-button {
    width:auto !important;
    min-width:140px !important;
    max-width:180px !important;
    min-height:54px !important;
    height:54px !important;

    align-self:center !important;
    justify-self:end !important;

    font-size:16px !important;
  }
}

@media (max-width:680px) {
  .nf-cart-tray .nf-guided-order-button {
    width:100% !important;
    min-width:0 !important;
    max-width:none !important;
    min-height:52px !important;
    height:52px !important;

    justify-self:stretch !important;
    font-size:16px !important;
  }
}

/* EXPANDED ORDER REVIEW — COLLAPSE + SAVINGS + USE IDEAS */

/* When expanded, Review Order becomes a compact collapse control. */
.nf-cart-tray-review-action.is-collapse {
  width:46px !important;
  height:42px !important;
  padding:0 !important;

  display:grid !important;
  place-items:center !important;

  border:1px solid rgba(255,255,255,.76) !important;
  border-radius:50% !important;

  background:rgba(255,255,255,.12) !important;
  color:#FFFFFF !important;
}

.nf-cart-tray-review-action.is-collapse svg {
  width:22px;
  height:22px;
}

/* Make the expanded area useful instead of one huge empty blue panel. */
.nf-cart-tray.open .nf-cart-items {
  display:grid !important;
  grid-template-columns:minmax(300px,1.15fr) minmax(300px,.85fr) !important;
  grid-auto-rows:auto !important;
  align-items:start !important;

  gap:14px 18px !important;

  min-height:0 !important;
  max-height:min(48vh,520px) !important;

  margin:0 0 16px !important;
  padding:16px !important;

  overflow-y:auto !important;

  border:1px solid rgba(255,255,255,.32) !important;
  border-radius:18px !important;
  background:rgba(255,255,255,.08) !important;
}

/* Selected products form a clean list in the left column. */
.nf-cart-tray.open .nf-cart-item {
  grid-column:1 !important;

  min-height:68px !important;
  padding:13px 14px !important;

  border:1px solid rgba(255,255,255,.24) !important;
  border-radius:13px !important;

  background:rgba(255,255,255,.10) !important;
}

.nf-cart-tray.open .nf-cart-item-name,
.nf-cart-tray.open .nf-cart-item-name strong,
.nf-cart-tray.open .nf-cart-item-name small,
.nf-cart-tray.open .nf-cart-item-qty {
  font-size:16px !important;
  line-height:1.35 !important;
}

/* ---------------------------------------------------------
   SAVINGS
   --------------------------------------------------------- */
.nf-cart-tray.open .nf-cart-savings {
  grid-column:2 !important;
  grid-row:1 !important;

  justify-self:stretch !important;

  display:grid !important;
  grid-template-columns:1fr auto !important;
  align-items:center !important;
  gap:2px 12px !important;

  margin:0 !important;
  padding:15px 17px !important;

  border:2px solid #F3C019 !important;
  border-radius:15px !important;

  background:
    linear-gradient(135deg,#FFF6C8 0%,#FFE681 100%) !important;

  color:#4A3313 !important;

  box-shadow:
    0 8px 22px rgba(86,54,0,.18),
    inset 0 1px 0 rgba(255,255,255,.72) !important;

  text-align:left !important;
}

.nf-cart-savings > span {
  grid-column:1 !important;

  color:#8A5900 !important;
  font-size:16px !important;
  font-weight:950 !important;
  line-height:1.1 !important;
  letter-spacing:.08em !important;
}

.nf-cart-savings > strong {
  grid-column:2 !important;
  grid-row:1 / span 2 !important;

  color:#173C52 !important;
  font-size:30px !important;
  font-weight:950 !important;
  line-height:1 !important;
}

.nf-cart-savings > small {
  grid-column:1 !important;

  color:#6C5320 !important;
  font-size:16px !important;
  font-weight:700 !important;
  line-height:1.25 !important;
}

/* ---------------------------------------------------------
   WAYS TO USE THE SELECTED HONEY
   --------------------------------------------------------- */
.nf-cart-use-ideas {
  grid-column:2 !important;
  grid-row:2 / span 50 !important;

  padding:18px !important;

  border:1px solid rgba(255,255,255,.34) !important;
  border-radius:16px !important;

  background:rgba(8,83,125,.18) !important;
  color:#FFFFFF !important;
}

.nf-cart-use-ideas-kicker {
  margin-bottom:5px !important;

  color:#FFF0A6 !important;
  font-size:16px !important;
  font-weight:950 !important;
  line-height:1.2 !important;
  letter-spacing:.08em !important;
  text-transform:uppercase !important;
}

.nf-cart-use-ideas > strong {
  display:block !important;

  color:#FFFFFF !important;
  font-size:20px !important;
  font-weight:950 !important;
  line-height:1.2 !important;
}

.nf-cart-use-ideas ul {
  display:grid !important;
  gap:9px !important;

  margin:14px 0 0 !important;
  padding-left:21px !important;
}

.nf-cart-use-ideas li {
  padding-left:2px !important;

  color:rgba(255,255,255,.96) !important;
  font-size:16px !important;
  font-weight:650 !important;
  line-height:1.45 !important;
}

.nf-cart-use-ideas li::marker {
  color:#FFE05B !important;
}


/* TABLET */
@media (max-width:900px) {
  .nf-cart-tray.open .nf-cart-items {
    grid-template-columns:1fr 1fr !important;
    max-height:52vh !important;
  }
}


/* MOBILE */
@media (max-width:680px) {
  .nf-cart-tray.open .nf-cart-items {
    grid-template-columns:1fr !important;
    gap:10px !important;

    max-height:55vh !important;
    padding:11px !important;
  }

  .nf-cart-tray.open .nf-cart-item,
  .nf-cart-tray.open .nf-cart-savings,
  .nf-cart-tray.open .nf-cart-use-ideas {
    grid-column:1 !important;
    grid-row:auto !important;
  }

  .nf-cart-savings > span,
  .nf-cart-savings > small,
  .nf-cart-use-ideas-kicker,
  .nf-cart-use-ideas li {
    font-size:16px !important;
  }

  .nf-cart-savings > strong {
    font-size:28px !important;
  }

  .nf-cart-use-ideas > strong {
    font-size:19px !important;
  }
}

/* STICKY JAR SIZE SWITCHER */

.nf-sticky-size-switcher.nf-market-size-switcher { position:static !important; top:auto !important; z-index:auto !important; box-shadow:none !important; backdrop-filter:none !important; margin:8px 0 12px !important; }
.nf-sticky-size-switcher {
  position:sticky !important;
  top:82px !important;
  z-index:85 !important;

  margin:16px 0 18px !important;
  padding:8px !important;

  border:1px solid rgba(226,182,47,.58) !important;
  border-radius:16px !important;

  background:rgba(255,253,247,.96) !important;
  box-shadow:0 8px 26px rgba(74,51,19,.13) !important;

  backdrop-filter:blur(12px) !important;
  -webkit-backdrop-filter:blur(12px) !important;
}

.nf-sticky-size-inner {
  display:flex !important;
  align-items:center !important;
  gap:12px !important;
}

.nf-sticky-size-label {
  flex:0 0 auto !important;

  display:flex !important;
  align-items:baseline !important;
  gap:7px !important;

  padding:0 8px !important;

  color:#082C5C !important;
  white-space:nowrap !important;
}

.nf-sticky-size-label > span {
  font-size:13px !important;
  font-weight:800 !important;
  letter-spacing:.06em !important;
  text-transform:uppercase !important;
}

.nf-sticky-size-label > strong {
  font-size:18px !important;
  font-weight:950 !important;
}

.nf-sticky-size-options {
  flex:1 1 auto !important;

  display:grid !important;
  grid-template-columns:repeat(3,minmax(0,1fr)) !important;
  gap:7px !important;
}

.nf-sticky-size-button {
  min-height:48px !important;

  display:flex !important;
  align-items:center !important;
  justify-content:center !important;
  gap:6px !important;

  padding:8px 12px !important;

  border:1px solid #D8C49E !important;
  border-radius:11px !important;

  background:#FFFFFF !important;
  color:#4A3313 !important;

  cursor:pointer !important;
  transition:
    transform .14s ease,
    border-color .14s ease,
    background .14s ease,
    box-shadow .14s ease !important;
}

.nf-sticky-size-button strong {
  font-size:16px !important;
  font-weight:950 !important;
}

.nf-sticky-size-button span {
  font-size:14px !important;
  font-weight:750 !important;
  opacity:.76 !important;
}

.nf-sticky-size-button:hover {
  transform:translateY(-1px) !important;
  border-color:#E3B11B !important;
}

.nf-sticky-size-button.selected {
  border:2px solid #DDA900 !important;

  background:
    linear-gradient(
      145deg,
      #FFE367 0%,
      #FFC91D 100%
    ) !important;

  color:#17120E !important;

  box-shadow:
    0 5px 13px rgba(133,89,0,.16),
    inset 0 1px 0 rgba(255,255,255,.65) !important;
}

.nf-sticky-size-button.selected span {
  opacity:.9 !important;
}


/* MOBILE */
@media (max-width:680px) {
  .nf-sticky-size-switcher {
    top:72px !important;

    margin:12px -4px 14px !important;
    padding:7px !important;

    border-radius:14px !important;
  }

  .nf-sticky-size-inner {
    display:block !important;
  }

  .nf-sticky-size-label {
    justify-content:space-between !important;
    width:100% !important;

    margin-bottom:6px !important;
    padding:0 4px !important;
  }

  .nf-sticky-size-label > span {
    font-size:12px !important;
  }

  .nf-sticky-size-label > strong {
    font-size:16px !important;
  }

  .nf-sticky-size-options {
    grid-template-columns:repeat(3,1fr) !important;
    gap:5px !important;
  }

  .nf-sticky-size-button {
    min-height:45px !important;
    padding:7px 5px !important;

    flex-direction:column !important;
    gap:1px !important;
  }

  .nf-sticky-size-button strong {
    font-size:15px !important;
  }

  .nf-sticky-size-button span {
    font-size:12px !important;
  }
}

.nf-sticky-size-switcher.nf-scroll-size-switcher {
  position:fixed !important;
  top:var(--nf-scroll-top, 76px) !important;
  left:50% !important;
  transform:translateX(-50%) !important;
  width:min(1140px, calc(100% - 24px)) !important;
  margin:0 !important;
  z-index:105 !important;
  box-sizing:border-box;
}
.nf-scroll-size-switcher .nf-sticky-size-options {
  grid-template-columns:repeat(4,minmax(0,1fr)) !important;
}
.nf-scroll-size-switcher .nf-sticky-size-button {
  min-width:0;
  text-decoration:none;
  white-space:normal;
  text-align:center;
}
@media (max-width:680px) {
  .nf-sticky-size-switcher.nf-scroll-size-switcher {
    width:calc(100% - 12px) !important;
    padding:5px !important;
  }
  .nf-scroll-size-switcher .nf-sticky-size-label {
    display:none !important;
  }
  .nf-scroll-size-switcher .nf-sticky-size-button {
    min-height:44px !important;
    padding:4px 2px !important;
  }
  .nf-scroll-size-switcher .nf-sticky-size-button strong {
    font-size:clamp(11px, 3.2vw, 14px) !important;
    line-height:1.1;
  }
  .nf-scroll-size-switcher .nf-sticky-size-button span {
    font-size:11px !important;
  }
}
.nf-order-gift-links {
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:10px;
  margin-top:16px;
}
.nf-order-gift-links .btn {
  width:100%;
  min-height:48px;
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:8px;
  font-weight:800;
  border-color:#D8C49E;
  background:#FFFFFF;
  color:#082C5C;
  text-decoration:none;
  white-space:normal;
  box-sizing:border-box;
}
@media (min-width:781px) {
  .nf-bundle-grid .nf-size-stack,
  .nf-bundle-grid.size-only .nf-size-stack {
    grid-template-columns:repeat(4,minmax(0,1fr)) !important;
  }
}
@media (min-width:521px) and (max-width:780px) {
  .nf-bundle-grid .nf-size-stack,
  .nf-bundle-grid.size-only .nf-size-stack {
    grid-template-columns:repeat(2,minmax(0,1fr));
  }
}
/* TOP PICKS — EXPLICIT ADD TO CART CTA */

.nf-top-add-cart {
  width:100% !important;
  min-height:48px !important;

  display:flex !important;
  align-items:center !important;
  justify-content:center !important;

  margin-top:14px !important;
  padding:11px 16px !important;

  border:2px solid #DDA900 !important;
  border-radius:12px !important;

  background:
    linear-gradient(
      145deg,
      #FFE050 0%,
      #FFC91D 100%
    ) !important;

  color:#17120E !important;

  font-size:16px !important;
  font-weight:950 !important;
  line-height:1.1 !important;
  letter-spacing:.01em !important;

  box-shadow:
    0 6px 14px rgba(108,73,0,.16),
    inset 0 1px 0 rgba(255,255,255,.65) !important;

  transition:
    transform .15s ease,
    box-shadow .15s ease !important;
}

.nf-top-card:hover .nf-top-add-cart {
  transform:translateY(-1px) !important;

  box-shadow:
    0 8px 17px rgba(108,73,0,.21),
    inset 0 1px 0 rgba(255,255,255,.65) !important;
}

.nf-top-add-cart.choose-size {
  border-color:#5A9BCB !important;
  background:#EEF7FC !important;
  color:#082C5C !important;
  box-shadow:none !important;
}

.nf-top-add-cart.sold-out {
  border-color:#D8CDBE !important;
  background:#F4F0EA !important;
  color:#897B6C !important;
  box-shadow:none !important;
}

/* TOP PICKS — REUSE THE EXACT PICK YOUR FLAVORS CONTROLS */
.nf-top-card {
  cursor:default !important;
}

.nf-top-pick-add,
.nf-top-pick-controls {
  position:static !important;
  order:80 !important;
  width:calc(100% - 28px) !important;
  margin:auto 14px 14px !important;
  flex:0 0 auto !important;
  box-sizing:border-box;
}

.nf-top-pick-add {
  min-height:46px !important;
}

@media (max-width:680px) {
  .nf-top-pick-add,
  .nf-top-pick-controls {
    width:calc(100% - 20px) !important;
    margin:auto 10px 11px !important;
  }
}

.nf-top-card:disabled .nf-top-add-cart {
  transform:none !important;
}

@media (max-width:680px) {
  .nf-top-add-cart {
    min-height:46px !important;
    margin-top:11px !important;
    padding:10px 12px !important;
    font-size:16px !important;
  }
}

/* TOP PICKS — FORCE CTA INTO LOWER CARD AREA */

.nf-top-card {
  display:flex !important;
  flex-direction:column !important;
}

.nf-top-add-cart {
  position:static !important;
  inset:auto !important;
  top:auto !important;
  right:auto !important;
  bottom:auto !important;
  left:auto !important;

  order:80 !important;

  width:calc(100% - 28px) !important;
  min-height:48px !important;

  margin:auto 14px 14px !important;
  padding:11px 16px !important;

  flex:0 0 auto !important;

  transform:none !important;
}

.nf-top-card:hover .nf-top-add-cart {
  transform:translateY(-1px) !important;
}

/* Product availability stays underneath the CTA */
.nf-top-price {
  position:static !important;
  order:90 !important;

  width:100% !important;

  margin:0 !important;
  padding:0 14px 16px !important;

  flex:0 0 auto !important;
}

/* Everything else remains above the purchasing CTA */
.nf-top-name,
.nf-top-name-above,
.nf-top-selected-price,
.nf-top-image-shell,
.nf-top-tagline,
.nf-top-limited-copy,
.nf-top-limited-badge {
  order:0 !important;
}

@media (max-width:680px) {
  .nf-top-add-cart {
    width:calc(100% - 20px) !important;
    min-height:46px !important;
    margin:auto 10px 11px !important;
  }

  .nf-top-price {
    padding:0 10px 13px !important;
  }
}

/* CART DISMISS + REOPEN */
.nf-cart-tray-close {
  order:99;
  width:42px;
  height:42px;
  flex:0 0 42px;
  display:grid;
  place-items:center;
  padding:0;
  border:1px solid rgba(255,255,255,.72);
  border-radius:50%;
  background:rgba(255,255,255,.14);
  color:#FFF;
  font:inherit;
  font-size:27px;
  font-weight:500;
  line-height:1;
  cursor:pointer;
  transition:background .18s ease, transform .18s ease;
}

.nf-cart-tray-close:hover {
  background:rgba(255,255,255,.25);
  transform:scale(1.04);
}

.nf-dock-cart-reopen {
  position:relative;
  width:44px;
  height:44px;
  flex:0 0 44px;
  display:grid;
  place-items:center;
  padding:0;
  border:1px solid #E2D6C4;
  border-radius:50%;
  background:#FFF;
  color:#147FBE;
  font:inherit;
  cursor:pointer;
  box-shadow:0 4px 12px rgba(15,73,108,.14);
}

.nf-dock-cart-reopen > span {
  position:absolute;
  top:-5px;
  right:-5px;
  min-width:19px;
  height:19px;
  padding:0 5px;
  display:grid;
  place-items:center;
  border-radius:999px;
  border:2px solid #FFF;
  background:#FFD43B;
  color:#082C5C;
  font-size:10px;
  font-weight:900;
  line-height:1;
}

/* MOBILE CART — CONDENSABLE SUMMARY */
.nf-cart-tray-actions {
  display:flex;
  align-items:center;
  gap:9px;
}

.nf-cart-tray-actions .nf-cart-tray-toggle {
  flex:1 1 auto;
  width:auto;
  min-width:0;
}

.nf-cart-compact-toggle {
  display:none;
}

@media (max-width:760px) {
  .nf-cart-tray-actions {
    width:100%;
    gap:9px;
  }

  .nf-cart-tray-actions .nf-cart-tray-toggle {
    min-height:48px;
    padding:5px 0 10px !important;
  }

  .nf-cart-compact-toggle {
    width:48px;
    height:48px;
    flex:0 0 48px;
    display:grid;
    place-items:center;
    padding:0;
    border:1px solid rgba(255,255,255,.68);
    border-radius:15px;
    background:rgba(255,255,255,.14);
    color:#FFFFFF;
    cursor:pointer;
    box-shadow:0 5px 14px rgba(15,73,108,.16);
  }

  .nf-cart-compact-toggle:active {
    transform:translateY(1px);
  }

  /*
    Compact mode removes bundle progress and individual items while
    retaining the totals and the primary Continue action.
  */
  /* MOBILE CART — COMPACT BUNDLE SUMMARY REMAINS VISIBLE */
  .nf-cart-tray.compact .nf-cart-items {
    display:none !important;
  }

  /*
    Condense bundle progress into one readable row instead of
    removing it from the tray completely.
  */
  .nf-cart-tray.compact .nf-cart-bundle-rail {
    display:grid !important;
    grid-template-columns:minmax(0,1fr) auto !important;
    align-items:center !important;
    gap:12px !important;
    width:100% !important;
    padding:8px 0 11px !important;
    border-right:0 !important;
    border-bottom:1px solid rgba(255,255,255,.32) !important;
  }

  .nf-cart-tray.compact .nf-cart-bundle-rail-copy {
    display:grid !important;
    gap:4px !important;
    min-width:0 !important;
  }

  .nf-cart-tray.compact .nf-cart-bundle-rail-heading {
    font-size:16px !important;
    line-height:1.2 !important;
  }

  .nf-cart-tray.compact .nf-cart-bundle-rail-status {
    display:block !important;
  }

  .nf-cart-tray.compact .nf-cart-bundle-rail-status strong {
    display:block !important;
    overflow:visible !important;
    font-size:17px !important;
    line-height:1.25 !important;
    white-space:normal !important;
    text-overflow:clip !important;
  }

  /*
    Hide only the longer instruction while compact.
  */
  .nf-cart-tray.compact .nf-cart-bundle-rail-status span {
    display:none !important;
  }

  .nf-cart-tray.compact .nf-cart-bundle-rail-jars {
    display:flex !important;
    align-items:center !important;
    justify-content:flex-end !important;
    gap:4px !important;
  }

  /*
    The selected-bundle status already reports completed bundles,
    so only the active progress jar is needed in compact mode.
  */
  .nf-cart-tray.compact
  .nf-cart-bundle-rail-jar.is-complete {
    display:none !important;
  }

  .nf-cart-tray.compact .nf-cart-bundle-rail-jar {
    flex-basis:48px !important;
  }

  .nf-cart-tray.compact .nf-cart-bundle-rail-jar svg {
    width:46px !important;
    height:46px !important;
  }

  .nf-cart-tray.compact .nf-cart-bundle-rail-jar > span {
    display:none !important;
  }

  .nf-cart-tray.compact .nf-cart-summary {
    grid-template-columns:1fr !important;
    gap:14px !important;
    padding-top:5px !important;
  }

  .nf-cart-tray.compact .nf-cart-totals {
    grid-column:1 !important;
    width:100% !important;
  }

  .nf-cart-tray.compact .nf-cart-summary > .btn {
    grid-column:1 !important;
    width:100% !important;
    max-width:none !important;
  }
}


/* MOBILE CART — FOUR OUNCE ONLY COLLAPSE */
@media (max-width:760px) {
  /*
    Compact mode keeps only the expand icon, totals and primary action.
    It is applied only while the 4 oz bundle size is selected.
  */
  .nf-cart-tray.compact .nf-cart-tray-actions {
    justify-content:flex-end !important;
  }

  .nf-cart-tray.compact .nf-cart-tray-toggle {
    display:none !important;
  }

  .nf-cart-tray.compact .nf-cart-compact-toggle {
    display:grid !important;
  }

  .nf-cart-tray.compact .nf-cart-items,
  .nf-cart-tray.compact .nf-cart-bundle-rail {
    display:none !important;
  }

  .nf-cart-tray.compact .nf-cart-summary {
    grid-template-columns:1fr !important;
    gap:14px !important;
    padding-top:2px !important;
  }

  .nf-cart-tray.compact .nf-cart-totals,
  .nf-cart-tray.compact .nf-cart-summary > .btn {
    grid-column:1 !important;
    width:100% !important;
    max-width:none !important;
  }
}


/* MOBILE CART — RIGHT-ALIGNED REVIEW ACTION */
@media (max-width:760px) {
  .nf-cart-tray-actions {
    display:flex !important;
    align-items:center !important;
    width:100% !important;
  }

  .nf-cart-tray-actions .nf-cart-tray-toggle {
    display:flex !important;
    align-items:center !important;
    justify-content:flex-start !important;
    width:100% !important;
    min-width:0 !important;
    gap:14px !important;
  }

  .nf-cart-tray-actions .nf-cart-tray-label {
    flex:1 1 auto !important;
    min-width:0 !important;
  }

  .nf-cart-tray-actions .nf-cart-tray-review-action {
    position:static !important;
    flex:0 0 auto !important;
    margin:0 0 0 auto !important;
    padding:9px 15px !important;
    border:1px solid rgba(255,255,255,.68) !important;
    border-radius:999px !important;
    background:rgba(255,255,255,.12) !important;
    font-size:16px !important;
    font-weight:800 !important;
    line-height:1 !important;
    white-space:nowrap !important;
  }
}


/* HERO WATERMARK LOGO — ALL VIEWPORTS + TEXTURE ICON REFINEMENT */
.nf-modern-hero-grid {
  position:relative;
  overflow:visible;
  isolation:isolate;
}

.nf-modern-hero-copy {
  position:relative;
  min-width:0;
  overflow:visible;
  isolation:isolate;
  z-index:2;
}

.nf-modern-hero-image {
  position:relative;
  z-index:2;
}

.nf-mobile-hero-logo {
  position:absolute !important;
  display:block !important;
  width:640px;
  height:640px;
  right:-250px;
  top:-22px;
  object-fit:contain;
  opacity:.075;
  pointer-events:none;
  user-select:none;
  z-index:1 !important;
  transform:rotate(-8deg);
  filter:drop-shadow(0 16px 34px rgba(51,32,10,.08));
}

.nf-modern-hero-copy > *:not(.nf-mobile-hero-logo) {
  position:relative;
  z-index:2;
}

.nf-type-choice-card {
  align-items:center;
  gap:14px;
}

.nf-type-choice-icon {
  width:58px;
  height:58px;
  min-width:58px;
  border-radius:16px;
  display:grid;
  place-items:center;
  background:linear-gradient(180deg, #F8FCFF 0%, #EAF6FF 100%);
  border:1px solid #C9DEED;
  box-shadow:0 10px 24px rgba(20,127,190,.10);
}

.nf-type-choice-card.selected .nf-type-choice-icon {
  background:linear-gradient(180deg, #F4FBFF 0%, #DFF3FF 100%);
  border-color:#147FBE;
  box-shadow:0 12px 26px rgba(20,127,190,.15);
}

.nf-type-choice-card.unavailable .nf-type-choice-icon {
  opacity:.55;
  filter:grayscale(.12);
}

.nf-type-question {
  font-size:28px;
  font-weight:900;
  line-height:1;
  color:#147FBE;
}

@media (min-width:1280px) {
  .nf-mobile-hero-logo {
    width:780px;
    height:780px;
    right:-330px;
    top:-78px;
    opacity:.08;
  }
}

@media (min-width:641px) and (max-width:1024px) {
  .nf-mobile-hero-logo {
    width:560px;
    height:560px;
    right:-210px;
    top:-8px;
    opacity:.075;
  }
}

@media (max-width:640px) {
  .nf-modern-hero-copy {
    overflow:hidden;
  }

  .nf-mobile-hero-logo {
    width:470px !important;
    height:470px !important;
    right:-220px !important;
    top:-75px !important;
    opacity:.10 !important;
    transform:rotate(-7deg) !important;
  }
}

.nf-admin-limited-preview.available {
  border:1px solid #D7A91A;
  background:#FFF1AF;
  color:#634500;
}

.nf-admin-limited-preview.empty {
  border:1px solid #D88989;
  background:#FFF0F0;
  color:#8E2525;
}

.nf-admin-limited-preview strong {
  flex-shrink:0;
  text-transform:uppercase;
  letter-spacing:.04em;
}

.nf-top-card-limited {
  position:relative;
  overflow:visible !important;
  border:3px solid #D88900 !important;
  background:
    linear-gradient(150deg,#FFF4AD,#F7C41C) !important;
  box-shadow:
    0 18px 38px rgba(181,116,0,.23) !important;
}

.nf-top-limited-badge {
  position:absolute;
  top:-12px;
  left:50%;
  z-index:4;
  transform:translateX(-50%);
  min-width:max-content;
  padding:6px 12px;
  border:2px solid #FFFFFF;
  border-radius:999px;
  background:#B72222;
  color:#FFFFFF;
  box-shadow:0 5px 12px rgba(91,18,18,.22);
  font-size:10px;
  font-weight:950;
  line-height:1;
  text-transform:uppercase;
  letter-spacing:.08em;
}

.nf-top-limited-copy {
  display:grid;
  gap:5px;
  margin:8px 0 2px;
  padding:8px 9px;
  border-radius:10px;
  background:rgba(255,255,255,.62);
  color:#604000;
  font-size:10.5px;
  line-height:1.35;
}

.nf-top-limited-copy span {
  font-weight:650;
}

.nf-top-limited-copy strong {
  color:#A51E1E;
  font-size:11.5px;
  font-weight:950;
  text-transform:uppercase;
  letter-spacing:.035em;
}

.nf-top-card-limited.selected,
.nf-top-card-limited:hover {
  border-color:#B72222 !important;
}

@media (max-width:700px) {
  .nf-admin-limited-grid {
    grid-template-columns:1fr;
  }

  .nf-admin-limited-preview {
    display:grid;
  }

  .nf-top-limited-badge {
    top:-10px;
    padding:5px 9px;
    font-size:9px;
  }
}


/* TOP PICKS SAVE CONFIRMATION */
.nf-admin-top-picks-saved,
.nf-admin-top-picks-saved:hover {
  border-color:#2F7D45 !important;
  background:#2F7D45 !important;
  color:#FFFFFF !important;
}

.nf-admin-top-pick-footer .btn:disabled {
  cursor:wait;
  opacity:.75;
}



/* QR market: match the clean stacked Scan & Shop reference. */
.nf-market-page { background:#fafafa !important; min-height:100vh; }
.nf-market-shell.nf-order-shell { margin:0 auto !important; padding:14px 15px 28px !important; width:100%; box-sizing:border-box; }
.nf-market-shell > .nf-order-panel { background:transparent !important; border:0 !important; box-shadow:none !important; border-radius:0 !important; padding:0 !important; }
.nf-market-page .nf-market-cart-pill { position:fixed; top:calc(30px + env(safe-area-inset-top,0px)); right:max(31px,calc((100vw - 640px)/2 + 31px)); z-index:350; display:flex; align-items:center; justify-content:center; gap:10px; min-width:76px; height:48px; border:0; border-radius:999px; background:#191919; color:#fff; font:500 18px/1 system-ui,sans-serif; padding:0 16px; cursor:pointer; box-shadow:none; }
.nf-market-page .nf-market-cart-pill:focus-visible,.nf-market-page .nf-market-action:focus-visible { outline:3px solid #777; outline-offset:3px; }
.nf-market-page .nf-market-launcher { background:#fff; border:1px solid #e2e2e2; border-radius:22px; padding:18px 18px 16px; margin:0 0 14px; color:#101010; box-shadow:none; font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
.nf-market-page .nf-market-launcher h1 { margin:0 0 16px; padding-right:92px; min-height:48px; display:flex; align-items:center; font:600 clamp(23px,5.5vw,32px)/1.15 system-ui,sans-serif; letter-spacing:-.65px; color:#101010; }
.nf-market-page .nf-market-actions { display:grid; grid-template-columns:minmax(0,1fr); gap:13px; }
.nf-market-page .nf-market-action { box-sizing:border-box; width:100%; min-height:61px; display:flex; align-items:center; justify-content:center; gap:10px; padding:13px 10px; border:1px solid #e1e1e1; border-radius:16px; background:#fff; color:#101010; font:400 clamp(18px,4.5vw,25px)/1.2 system-ui,sans-serif; cursor:pointer; text-align:center; box-shadow:none; }
.nf-market-page .nf-market-action.nf-market-scan { min-height:132px; flex-direction:column; gap:14px; background:#f0f0f0; border-color:transparent; font-weight:600; }
.nf-market-page .nf-market-action[aria-pressed="true"] { border-color:#888; }
.nf-market-page .nf-market-action svg { flex-shrink:0; }
.nf-market-page .nf-market-shell > .nf-order-panel > section[aria-label="Holiday gift sets"] { padding-top:65px !important; }
@media(min-width:600px){.nf-market-page .nf-market-launcher{padding:22px;}.nf-market-page .nf-market-cart-pill{top:36px;right:max(37px,calc((100vw - 640px)/2 + 37px));}.nf-market-page .nf-market-action.nf-market-scan{min-height:150px;}.nf-market-page .nf-market-action{min-height:68px;}}

/* SIMPLIFIED ON-DEMAND CART + FULL-SCREEN FULFILLMENT */
.nf-cart-simple {
  z-index:340 !important;
}
.nf-cart-simple .nf-cart-tray-inner {
  width:min(920px,100%) !important;
  max-width:920px !important;
  margin:0 auto !important;
}
.nf-cart-simple .nf-cart-simple-header {
  flex:0 0 auto;
  justify-content:space-between;
  padding:0 0 16px;
  border-bottom:1px solid rgba(255,255,255,.34);
}
.nf-cart-simple-title {
  min-width:0;
  display:flex;
  align-items:center;
  gap:12px;
  color:#FFFFFF;
}
.nf-cart-simple-title > div {
  min-width:0;
  display:grid;
  gap:2px;
}
.nf-cart-simple-title span {
  font-size:13px;
  font-weight:950;
  letter-spacing:.11em;
  text-transform:uppercase;
}
.nf-cart-simple-title strong {
  font-size:18px;
  line-height:1.25;
}
.nf-cart-simple .nf-cart-items {
  flex:1 1 auto !important;
  min-height:0;
  max-height:none !important;
  overflow-y:auto;
  margin:18px 0 !important;
  padding:8px !important;
  border-radius:16px;
  background:rgba(255,255,255,.11);
}
.nf-cart-simple .nf-cart-summary {
  flex:0 0 auto;
  display:grid !important;
  grid-template-columns:minmax(0,1fr) minmax(190px,260px) !important;
  align-items:end !important;
  gap:20px !important;
  padding:18px 0 0 !important;
  border-top:1px solid rgba(255,255,255,.34);
}
.nf-cart-simple .nf-cart-totals {
  min-width:0;
  display:grid;
  gap:10px;
  color:#FFFFFF;
  font-size:16px !important;
  line-height:1.35 !important;
}
.nf-cart-simple .nf-cart-totals-row {
  display:flex;
  align-items:baseline;
  justify-content:space-between;
  gap:18px;
}
.nf-cart-simple .nf-cart-totals-row span,
.nf-cart-simple .nf-cart-totals-row strong {
  margin:0 !important;
  font-size:16px !important;
  line-height:1.35 !important;
  letter-spacing:0 !important;
}
.nf-cart-simple .nf-cart-totals-row strong {
  flex:0 0 auto;
  font-weight:900;
}
.nf-cart-simple .nf-cart-discount-row {
  color:#FFF1AE;
}
.nf-cart-simple .nf-cart-grand-total {
  display:grid;
  gap:3px;
  margin-top:4px;
  padding-top:11px;
  border-top:1px solid rgba(255,255,255,.25);
}
.nf-cart-simple .nf-cart-grand-total span {
  margin:0 !important;
  font-size:13px !important;
  font-weight:950 !important;
  line-height:1.2 !important;
  letter-spacing:.1em !important;
  text-transform:uppercase;
}
.nf-cart-simple .nf-cart-grand-total strong {
  margin:0 !important;
  font-size:clamp(40px,6vw,58px) !important;
  font-weight:950 !important;
  line-height:1 !important;
  letter-spacing:.01em !important;
}
.nf-cart-simple .nf-cart-summary > .btn {
  width:100% !important;
  max-width:none !important;
  min-height:58px !important;
  grid-column:auto !important;
  padding:15px 18px !important;
  border-radius:17px !important;
  font-size:18px !important;
}
.nf-checkout-overlay {
  position:fixed;
  inset:0;
  z-index:340;
  min-height:100dvh;
  overflow-y:auto;
  overscroll-behavior:contain;
  padding:
    calc(18px + env(safe-area-inset-top))
    clamp(14px,4vw,52px)
    calc(28px + env(safe-area-inset-bottom));
  background:linear-gradient(180deg,#249FE8 0%,#147FBE 100%);
}
.nf-checkout-overlay-shell {
  width:min(900px,100%);
  margin:0 auto;
}
.nf-checkout-overlay-header {
  display:flex;
  align-items:flex-start;
  justify-content:space-between;
  gap:18px;
  padding-bottom:16px;
  color:#FFFFFF;
  border-bottom:1px solid rgba(255,255,255,.34);
}
.nf-checkout-overlay-kicker {
  font-size:12px;
  font-weight:950;
  letter-spacing:.13em;
  text-transform:uppercase;
  color:#FFF1AE;
}
.nf-checkout-overlay-header h2 {
  margin:3px 0 0;
  color:#FFFFFF;
  font-family:'Bebas Neue',Impact,sans-serif;
  font-size:clamp(42px,7vw,64px);
  line-height:.95;
  letter-spacing:.01em;
}
.nf-checkout-overlay-header p {
  max-width:620px;
  margin:7px 0 0;
  color:rgba(255,255,255,.9);
  font-size:15px;
  font-weight:650;
  line-height:1.5;
}
.nf-checkout-overlay-back {
  flex:0 0 auto;
  min-height:44px;
  padding:10px 15px;
  border:1px solid rgba(255,255,255,.74);
  border-radius:999px;
  background:rgba(255,255,255,.14);
  color:#FFFFFF;
  font:inherit;
  font-size:14px;
  font-weight:900;
  cursor:pointer;
}
.nf-checkout-overlay-back:hover {
  background:rgba(255,255,255,.24);
}
.nf-checkout-overlay-content {
  display:grid;
  gap:18px;
  margin-top:18px;
  padding-bottom:30px;
}
.nf-checkout-overlay .nf-fulfillment-section {
  margin:0 !important;
}
/* Public cart fulfillment: make Shipping easy to see and read, including on phones. */
.nf-checkout-overlay .nf-shipping-method {
  display:flex !important;
  flex-direction:column !important;
  justify-content:center !important;
  align-items:flex-start !important;
  width:100% !important;
  min-height:112px !important;
  margin-top:13px !important;
  padding:20px 22px !important;
  text-align:left !important;
  background:#FFF0AD !important;
  color:#2C210F !important;
  border:3px solid #9B6900 !important;
  border-radius:16px !important;
  box-shadow:0 8px 22px rgba(74,51,19,.18) !important;
  cursor:pointer;
}
.nf-checkout-overlay .nf-shipping-method.on {
  background:#FFDA57 !important;
  border-color:#6D4A00 !important;
}
.nf-checkout-overlay .nf-shipping-method:focus-visible,
.nf-checkout-overlay .nf-shipping-switch:focus-visible {
  outline:4px solid #125D87 !important;
  outline-offset:3px;
}
.nf-checkout-overlay .nf-shipping-method-label {
  font-size:clamp(25px, 4vw, 32px) !important;
  font-weight:900 !important;
  line-height:1.15 !important;
  letter-spacing:.015em !important;
  color:#281B0D !important;
}
.nf-checkout-overlay .nf-shipping-method-detail {
  display:block;
  margin-top:7px;
  font-size:17px !important;
  line-height:1.4 !important;
  font-weight:750 !important;
  color:#332511 !important;
}
.nf-checkout-overlay .nf-shipping-threshold-note {
  margin-top:10px;
  padding:14px 16px;
  border:2px solid #AD7A0B;
  border-radius:12px;
  background:#FFF9E7;
  color:#332511;
  font-size:16px;
  line-height:1.55;
  font-weight:650;
}
.nf-checkout-overlay .nf-shipping-out-of-area {
  margin-top:12px;
  padding:17px;
  border:2px solid #A8740B;
  border-radius:14px;
  background:#FFF8E6;
  color:#2E2417;
  font-size:16px;
  line-height:1.5;
}
.nf-checkout-overlay .nf-shipping-switch {
  width:100%;
  min-height:52px;
  margin-top:13px;
  padding:13px 17px;
  background:#FFE07B !important;
  color:#28200F !important;
  border:2px solid #95650C !important;
  border-radius:12px;
  font-size:19px !important;
  font-weight:900 !important;
}
@media (max-width:760px) {
  .nf-checkout-overlay .nf-shipping-method { min-height:118px !important; padding:20px 17px !important; }
  .nf-checkout-overlay .nf-shipping-method-detail { font-size:16px !important; }
}

.nf-checkout-details-card {
  padding:22px 18px;
  border:2px solid #F7C41C;
  border-radius:18px;
  background:linear-gradient(135deg,#FFFDF6 0%,#FFF4CC 100%);
  color:#3A2B1E;
  box-shadow:0 16px 38px rgba(20,77,111,.18);
}
.nf-checkout-details-card #order-details-section {
  margin-top:0 !important;
  color:#082C5C;
}
.nf-checkout-details-card .nf-details-continue {
  margin-bottom:0;
}
@media (max-width:760px) {
  .nf-cart-simple .nf-cart-summary {
    grid-template-columns:1fr !important;
    gap:15px !important;
  }
  .nf-cart-simple .nf-cart-summary > .btn {
    grid-column:1 !important;
  }
  .nf-checkout-overlay {
    padding:
      calc(14px + env(safe-area-inset-top))
      12px
      calc(20px + env(safe-area-inset-bottom));
  }
  .nf-checkout-overlay-header {
    gap:12px;
  }
  .nf-checkout-overlay-header h2 {
    font-size:44px;
  }
  .nf-checkout-overlay-header p {
    font-size:14px;
  }
  .nf-checkout-overlay-back {
    padding:9px 12px;
  }
  .nf-checkout-details-card {
    padding:18px 14px;
  }
}

/* Market cart: a single full-screen scroll surface, not a shrinking item pane. */
.nf-market-page .nf-market-cart-dialog.nf-cart-tray.open {
  position:fixed !important;
  inset:0 !important;
  z-index:600 !important;
  width:100% !important;
  height:100vh !important;
  height:100dvh !important;
  max-height:none !important;
  display:block !important;
  overflow-x:hidden !important;
  overflow-y:auto !important;
  overscroll-behavior:contain !important;
  -webkit-overflow-scrolling:touch;
  contain:none !important;
  box-sizing:border-box !important;
  background:linear-gradient(180deg,#249FE8 0%,#147FBE 100%) !important;
}
.nf-market-page .nf-market-cart-dialog .nf-cart-tray-inner {
  display:flex !important;
  flex-direction:column !important;
  align-items:stretch !important;
  justify-content:flex-start !important;
  height:auto !important;
  min-height:100% !important;
  max-height:none !important;
  width:min(640px,100%) !important;
  box-sizing:border-box !important;
  padding:16px 14px calc(24px + env(safe-area-inset-bottom,0px)) !important;
  overflow:visible !important;
}
.nf-market-page .nf-market-cart-dialog .nf-cart-simple-header {
  position:static !important;
  flex:0 0 auto !important;
  margin-bottom:12px !important;
}
.nf-market-page .nf-market-cart-dialog.nf-cart-tray.open .nf-cart-items {
  display:grid !important;
  grid-template-columns:minmax(0,1fr) !important;
  grid-auto-rows:auto !important;
  align-content:start !important;
  flex:0 0 auto !important;
  height:auto !important;
  min-height:84px !important;
  max-height:none !important;
  overflow:visible !important;
  margin:0 0 16px !important;
  padding:8px !important;
  gap:8px !important;
}
.nf-market-page .nf-market-cart-dialog.nf-cart-tray.open .nf-cart-item {
  display:grid !important;
  grid-template-columns:10px minmax(0,1fr) 34px 24px 34px 34px !important;
  grid-column:1 !important;
  grid-row:auto !important;
  align-items:center !important;
  gap:6px !important;
  height:auto !important;
  min-height:76px !important;
  padding:10px 8px !important;
  overflow:visible !important;
  box-sizing:border-box !important;
}
.nf-market-page .nf-market-cart-dialog .nf-cart-item-name strong,
.nf-market-page .nf-market-cart-dialog .nf-cart-item-name small {
  white-space:normal !important;
  overflow:visible !important;
  overflow-wrap:anywhere !important;
  text-overflow:clip !important;
  color:#fff !important;
}
.nf-market-page .nf-market-cart-dialog.nf-cart-tray.open .nf-cart-item-name strong {font-size:16px !important;}
.nf-market-page .nf-market-cart-dialog.nf-cart-tray.open .nf-cart-item-name small {font-size:12px !important;}
.nf-market-page .nf-market-cart-dialog.nf-cart-tray.open .nf-cart-item button {
  width:34px !important;
  height:38px !important;
  min-width:0 !important;
  padding:0 !important;
  line-height:1 !important;
}
.nf-market-page .nf-market-cart-dialog .nf-cart-summary {
  flex:0 0 auto !important;
  display:grid !important;
  grid-template-columns:minmax(0,1fr) !important;
  align-items:stretch !important;
  gap:12px !important;
  height:auto !important;
  overflow:visible !important;
}
.nf-market-page .nf-market-cart-dialog .nf-cart-summary > * {grid-column:1 !important; min-width:0;}
@media(max-width:390px) {
  .nf-market-page .nf-market-cart-dialog.nf-cart-tray.open .nf-cart-item {
    grid-template-columns:10px minmax(0,1fr) 40px 28px 40px 40px !important;
    gap:5px !important;
  }
  .nf-market-page .nf-market-cart-dialog .nf-cart-item-dot {grid-row:1;grid-column:1;}
  .nf-market-page .nf-market-cart-dialog .nf-cart-item-name {grid-row:1;grid-column:2 / -1;}
  .nf-market-page .nf-market-cart-dialog .nf-cart-item > button:nth-child(3) {grid-row:2;grid-column:3;}
  .nf-market-page .nf-market-cart-dialog .nf-cart-item-qty {grid-row:2;grid-column:4;}
  .nf-market-page .nf-market-cart-dialog .nf-cart-item > button:nth-child(5) {grid-row:2;grid-column:5;}
  .nf-market-page .nf-market-cart-dialog .nf-cart-item > button:nth-child(6) {grid-row:2;grid-column:6;}
}

/* Market scanner is the primary action; keep secondary navigation compact. */
.nf-market-page .nf-market-launcher .nf-market-actions {
  display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0 0;
}
.nf-market-page .nf-market-launcher .nf-market-actions .nf-market-action {
  font:600 13px/1.25 system-ui,sans-serif;min-height:48px;padding:10px 6px;border-radius:10px;flex-direction:row;gap:5px;
}
.nf-market-page .nf-market-launcher .nf-market-actions .nf-market-action svg {width:18px;height:18px;}
.nf-market-page .nf-market-launcher .nf-market-actions .nf-market-action[aria-pressed="true"] {background:#191919;color:white;border-color:#191919;}
.nf-market-page .nf-market-launcher .nf-market-actions .nf-market-scan {grid-column:1 / -1;min-height:48px;background:#f0f0f0;}
.nf-market-page .nf-market-launcher .nf-market-actions .nf-market-scan[aria-pressed="true"] {background:#191919;color:white;}
`;

export default function App() {
  const [cat, setCat] = useState(null);
  const [boot, setBoot] = useState(null);
  const [view, setView] = useState(() =>
    partnerLoginFromUrl()
      ? "partnerPortal"
      : myNectarFusionsFromUrl()
        ? "myNectarFusions"
        : specialEventReturnFromUrl()
          ? "events"
          : publicViewFromUrl() || "shop"
  );
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const [user, setUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [cart, setCart] = useState([]);
  const [marketMode, setMarketMode] = useState(() => /^\/market\/?$/.test(window.location.pathname));
  const [marketProductName, setMarketProductName] = useState("");
  const [marketScannedName,setMarketScannedName]=useState("");
  const [marketScannedLot,setMarketScannedLot]=useState(null);
  const [marketBearLot,setMarketBearLot]=useState(null);
  const [marketBrowse, setMarketBrowse] = useState(false);
  const [marketGifts, setMarketGifts] = useState(false);
  const [marketGiftPanel,setMarketGiftPanel]=useState("");
  const [marketBearSize,setMarketBearSize]=useState("");
  const [marketBearFlavor,setMarketBearFlavor]=useState("");
  const [marketBearScan,setMarketBearScan]=useState("");
  const [marketBearScanMode,setMarketBearScanMode]=useState(false);
  const [marketSearchVersion,setMarketSearchVersion]=useState(0);
  const [marketAddedToast,setMarketAddedToast]=useState(null);
  const marketCheckoutAttempt = useRef(null);
  const marketCheckoutLock = useRef(false);
  const [marketTinOptions,setMarketTinOptions]=useState({});
  useEffect(()=>{
    if(!marketAddedToast)return;
    const timeout=window.setTimeout(()=>setMarketAddedToast(null),2200);
    return ()=>window.clearTimeout(timeout);
  },[marketAddedToast]);
  const addScannedLot=useCallback(async(lot,bearsOnly=false,isCurrent=()=>true)=>{
    if(!lot?.id||!lot?.code||busy)throw Error("Please finish your current action and try scanning again.");
    const pair=lot.sizeId==="gift-bear-pair";
    const bear=["gift-bear-6oz","gift-bear-13oz"].includes(lot.sizeId)||pair;
    const packed=TIN_SIZE_IDS.has(lot.sizeId)||GLOBE_SIZE_IDS.has(lot.sizeId);
    const gift=bear||packed;
    if(bearsOnly&&!bear)throw Error("This is not a gift bear barcode. Scan the correct gift or return to Scan & Shop.");
    if(!gift&&!["4oz","7oz","1lb"].includes(lot.sizeId)||!["regular","spun"].includes(lot.texture))throw Error("This lot's size or texture is not supported for market shopping.");
    let catalog=cat;
    if(gift){
      try{catalog=await api.getCatalog();}catch{throw Error("Unable to verify current gift inventory. Try again.");}
      if(!isCurrent())return;
      setCat(catalog);
    }
    const complete=(name,detail)=>{
      setMarketScannedLot(null);setMarketBearLot(null);setMarketGifts(false);setMarketGiftPanel("");setMarketBearSize("");setMarketBearFlavor("");setMarketBearScan("");setMarketBearScanMode(false);setMarketBrowse(false);setMarketProductName("");setMarketScannedName("");setMarketSearchVersion(v=>v+1);setCartOpen(false);setCheckoutOpen(false);setErr(null);
      setMarketAddedToast({name,detail});window.scrollTo(0,0);
    };
    const remaining=(flavor,sizeId,lines)=>{const row=flavor?.stock?.[sizeId+":regular"];return row?.in_stock===true&&row.on_hand!=null&&Number.isInteger(Number(row.on_hand))?Number(row.on_hand)-lines.filter(x=>x.flavor_id===flavor.id&&x.size_id===sizeId&&x.type==="regular").reduce((n,x)=>n+x.qty,0):0;};
    if(pair){
      const parts=lot.components||[];
      if(parts.length!==2||new Set(parts.map(x=>x.role)).size!==2||!parts.every(x=>["raw","cranberry"].includes(x.role)&&x.id&&x.sizeId==="gift-bear-6oz"&&x.texture==="regular"))throw Error("Bundle component lots are invalid.");
      const lines=parts.map(part=>{
        const flavor=catalog.flavors.find(x=>x.id===part.flavorId&&x.active!==false);
        if(!flavor||remaining(flavor,part.sizeId,cart)<1)throw Error("A component bear is sold out or already in your cart.");
        return {pairRole:part.role,flavor_id:flavor.id,flavor:flavor.name,hex:flavor.hex,size_id:part.sizeId,type:"regular",qty:1,marketScanned:true,marketLotId:part.id,marketLotCode:part.code,marketBundleLotCode:lot.code};
      });
      if(cart.some(x=>x.pairRole&&!lines.some(y=>y.pairRole===x.pairRole&&y.marketLotId===x.marketLotId)))throw Error("Remove the existing manually selected bear bundle before scanning its lot.");
      if(!isCurrent())return;
      setCart(current=>{
        if(lines.some(x=>remaining(catalog.flavors.find(f=>f.id===x.flavor_id),x.size_id,current)<1))return current;
        let next=[...current];
        for(const line of lines){const idx=next.findIndex(x=>x.pairRole===line.pairRole&&x.marketLotId===line.marketLotId);if(idx<0)next.push(line);else next[idx]={...next[idx],qty:next[idx].qty+1};}
        return next;
      });
      complete("Raw + Cranberry Bear Bundle","2 × 6 oz · $38.99");return;
    }
    let f=catalog?.flavors?.find(x=>x.id===lot.flavorId&&x.active!==false);
    let size=catalog?.sizes?.find(x=>x.id===lot.sizeId);
    if(!f||!size||!f.stock?.[`${lot.sizeId}:${lot.texture}`]){
      try{catalog=await api.getCatalog();}catch{throw Error("Unable to refresh product availability. Try scanning again.");}
      if(!isCurrent())return;
      setCat(catalog);
      f=catalog?.flavors?.find(x=>x.id===lot.flavorId&&x.active!==false);
      size=catalog?.sizes?.find(x=>x.id===lot.sizeId);
    }
    if(!isCurrent())return;
    if(!f||!size)throw Error("This lot is registered, but its product or size is missing from the current shop catalog.");
    if(!f.stock?.[`${lot.sizeId}:${lot.texture}`])throw Error(f.name+" · "+size.label+" is marked unavailable in inventory. Ask a team member to verify stock.");
    if(bear&&(lot.texture!=="regular"||!isAllowedGiftFlavor(lot.sizeId,f.name)))throw Error("This lot does not match a gift bear option.");
    if(packed&&(lot.texture!=="regular"||f.name.trim().toLowerCase()!=="original"))throw Error("This lot does not match a prepacked gift.");
    if(gift&&remaining(f,lot.sizeId,cart)<1)throw Error("This gift is sold out or all available units are already in your cart.");
    const match=x=>x.marketLotId===lot.id&&x.flavor_id===f.id&&x.size_id===lot.sizeId&&x.type===lot.texture&&!x.pairRole;
    if((cart.find(match)?.qty||0)>=99)throw Error("You have reached the maximum quantity for this lot.");
    const boxed=lot.sizeId==="gift-bear-6oz";
    const line={flavor_id:f.id,flavor:f.name,hex:f.hex,size_id:lot.sizeId,type:lot.texture,qty:1,marketScanned:true,marketLotId:lot.id,marketLotCode:lot.code,...(boxed?{boxed:true,giftWrap:true,giftTag:""}:{}),...(lot.sizeId==="gift-bear-13oz"?{marketBearGift:true}:{})};
    setCart(current=>{
      if(gift&&remaining(f,lot.sizeId,current)<1)return current;
      const index=current.findIndex(match);
      if(index<0)return [...current,line];
      if(current[index].qty>=99)return current;
      return current.map((x,i)=>i===index?{...x,qty:x.qty+1}:x);
    });
    complete(packed?size.label:f.name,bear?(boxed?"6 oz Gift Set":"13 oz Gift Set"):packed?"Prepacked gift":size.label);
  },[cat,cart,busy]);
  const handleBearScan=useCallback((_name,scanned=false,lot=null,isCurrent)=>{if(scanned)return addScannedLot(lot,true,isCurrent);},[addScannedLot]);
  const changeMarketQuery=useCallback((name,scanned=false,lot=null,isCurrent)=>{
    if(scanned)return addScannedLot(lot,false,isCurrent);
    setMarketBrowse(false);setMarketScannedLot(null);setMarketProductName(name);setMarketScannedName("");
  },[addScannedLot]);
  const [marketStatus, setMarketStatus] = useState("loading");
  const [activeMarketIds, setActiveMarketIds] = useState([]);
  const [selectedMarketId, setSelectedMarketId] = useState("");
  const activeMarkets = useMemo(() => (cat?.marketDates || []).filter(m => activeMarketIds.includes(m.id)), [cat, activeMarketIds]);
  const marketEntry = activeMarkets.find(m=>m.id===selectedMarketId) || (activeMarkets.length===1 ? activeMarkets[0] : null);
  useEffect(() => {
    if (!marketMode) return;
    const ctrl = new AbortController();
    fetch("/.netlify/functions/active-market-checkout", {signal:ctrl.signal,cache:"no-store"})
      .then(r => { if(!r.ok) throw new Error("Market availability"); return r.json(); })
      .then(x=>{ if(!ctrl.signal.aborted){ setActiveMarketIds(Array.isArray(x.marketDateIds)?x.marketDateIds:[]); setMarketStatus("ready"); } })
      .catch(()=>{if(!ctrl.signal.aborted)setMarketStatus("error");});
    return ()=>ctrl.abort();
  }, [marketMode]);
  const [pickSize, setPickSize] = useState("4oz");
  const [pickType, setPickType] = useState("regular");
  const [typeInfo, setTypeInfo] = useState(false);
  const [typeNotice, setTypeNotice] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [cartTrayDismissed, setCartTrayDismissed] = useState(false);
  const [cartSummaryCompact, setCartSummaryCompact] = useState(false);
  const [partnerCartCount, setPartnerCartCount] = useState(0);
  const [dockHasEntered, setDockHasEntered] = useState(false);
  const siteSearchRef = useRef(null);
  const shopScrollRestoreRef = useRef(null);
  const [scrollSizeBar, setScrollSizeBar] = useState(null);
  const publicRouteSyncRef = useRef(false);
  const [siteSearchHelp, setSiteSearchHelp] = useState("");
  const [siteSearchOpen, setSiteSearchOpen] = useState(false);
  const [searchedOrderNo, setSearchedOrderNo] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [continueAttemptKey, setContinueAttemptKey] = useState("");
  const [continueHelp, setContinueHelp] = useState("");
  const [topPickFocusId, setTopPickFocusId] = useState("");
  const [deliveryWarningDismissedAt, setDeliveryWarningDismissedAt] = useState(null);
  const [method, setMethod] = useState(null);
  const [zip, setZip] = useState("");
  const [slot, setSlot] = useState(null);
  const [cust, setCust] = useState({ name: "", phone: "", email: "", address: "", city: "", notes: "" });
  const [jarReturnRequest, setJarReturnRequest] = useState({ sixLb: 0 }); // nf-jar-return-immediate-v2
  const [receipt, setReceipt] = useState(null);
  const [ctaOff, setCtaOff] = useState(false);
  const [tick, setTick] = useState(0);
  const [checkoutQuote, setCheckoutQuote] = useState(null);
  const [checkoutQuoteError, setCheckoutQuoteError] = useState("");
  const [checkoutQuoteRefresh, setCheckoutQuoteRefresh] = useState(0);

  const [plan, setPlan] = useState(null);
  const [cadence, setCadence] = useState("2mo");
  const [subMethod, setSubMethod] = useState(null);
  const [subZip, setSubZip] = useState("");
  const [subDone, setSubDone] = useState(null);
  const [flavorMode, setFlavorMode] = useState("surprise");
  const [flavorPreferences, setFlavorPreferences] = useState([]);
  const [flavorRequests, setFlavorRequests] = useState("");
  const [subMarketDateId, setSubMarketDateId] = useState("");
  const [subMarketPopupStep, setSubMarketPopupStep] = useState(0);

  useEffect(() => {
    if (!reviewOpen && !typeInfo && !checkoutOpen && !(marketMode && cartOpen)) return undefined;

    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
    };
  }, [reviewOpen, typeInfo, checkoutOpen, marketMode, cartOpen]);

  const reload = useCallback(async () => {
    try { setCat(await api.getCatalog()); }
    catch (e) { setBoot(e.message); }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    if (cart.length === 0) {
      setCartTrayDismissed(false);
      if(!marketMode)setCartOpen(false);
      setCheckoutOpen(false);
    }
  }, [cart,marketMode]);

  useEffect(() => {
    const syncPartnerCartCount = () =>
      setPartnerCartCount(getPartnerStoreCartCount());

    syncPartnerCartCount();
    window.addEventListener(
      "nf-partner-cart-changed",
      syncPartnerCartCount
    );

    return () =>
      window.removeEventListener(
        "nf-partner-cart-changed",
        syncPartnerCartCount
      );
  }, []);

  useLayoutEffect(() => {
    const restore = shopScrollRestoreRef.current;
    if (restore === null || typeof window === "undefined") return;

    shopScrollRestoreRef.current = null;

    if (
      restore.anchor &&
      restore.top !== null &&
      typeof document !== "undefined" &&
      document.contains(restore.anchor)
    ) {
      const nextTop =
        restore.anchor.getBoundingClientRect().top;
      const delta = nextTop - restore.top;

      if (Math.abs(delta) > 0.5) {
        window.scrollBy({
          top: delta,
          left: 0,
          behavior: "auto",
        });
      }
      return;
    }

    window.scrollTo({
      top: restore.y,
      left: 0,
      behavior: "auto",
    });
  }, [cart, pickSize, pickType]);

  // Keep a top-level fixed size bar available while scrolling, except when the
  // original size row is visible. Do not let the order panel's stacking context hide it.
  useLayoutEffect(() => {
    if (!cat || marketMode || view !== "shop" || cartOpen || checkoutOpen || reviewOpen || typeInfo || menuOpen || accountMenuOpen) {
      setScrollSizeBar(null);
      return;
    }
    const row = document.querySelector(".nf-bundle-builder .nf-size-stack");
    if (!row) { setScrollSizeBar(null); return; }
    let frame = 0;
    const measure = () => {
      const header = document.querySelector(".nf-modern-nav");
      const top = Math.max(0, Math.ceil(header?.getBoundingClientRect().bottom || 0));
      const rect = row.getBoundingClientRect();
      const rowVisible = rect.bottom > top && rect.top < window.innerHeight;
      const visible = window.scrollY > 8 && !rowVisible;
      setScrollSizeBar(prev => {
        if (!visible) return prev === null ? prev : null;
        return prev?.top === top ? prev : { top };
      });
    };
    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => { frame = 0; measure(); });
    };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(row);
    if (document.documentElement) observer?.observe(document.documentElement);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [cat, marketMode, view, cartOpen, checkoutOpen, reviewOpen, typeInfo, menuOpen, accountMenuOpen, pickSize]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const timer = window.setTimeout(() => setDockHasEntered(true), 80);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!topPickFocusId || typeof window === "undefined") {
      return undefined;
    }

    const timer = window.setTimeout(
      () => setTopPickFocusId(""),
      3600
    );

    return () => window.clearTimeout(timer);
  }, [topPickFocusId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setMenuOpen(false);
    setSiteSearchOpen(false);
    setSiteSearchHelp("");
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    });
  }, [view]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (publicRouteSyncRef.current) {
      publicRouteSyncRef.current = false;
      return;
    }

    if (
      tokenFromUrl() ||
      clubTokenFromUrl() ||
      partnerLoginFromUrl() ||
      myNectarFusionsFromUrl() ||
      specialEventReturnFromUrl()
    ) {
      return;
    }

    const nextPath = marketMode && view === "shop" ? "/market" : publicPathForView(view);
    if (!nextPath) return;

    const currentPath = normalizePublicPath(
      window.location.pathname
    );

    if (currentPath === nextPath) return;

    window.history.pushState(
      { view },
      "",
      nextPath
    );
  }, [view, marketMode]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    const privateRoute =
      (marketMode && view === "shop") ||
      Boolean(tokenFromUrl()) ||
      Boolean(clubTokenFromUrl()) ||
      partnerLoginFromUrl() ||
      myNectarFusionsFromUrl() ||
      ["admin", "login", "partnerPortal", "myNectarFusions"].includes(view);

    const seo = SEO_BY_VIEW[view] || SEO_BY_VIEW.shop;
    const publicPath = publicPathForView(view) || "/";
    const canonicalUrl = `${SEO_ORIGIN}${publicPath}`;
    const imageUrl = `${SEO_ORIGIN}${seo.image}`;

    document.title = privateRoute ? "NectarFusions" : seo.title;

    setSeoMeta(
      "name",
      "description",
      privateRoute
        ? "Secure NectarFusions account and order information."
        : seo.description
    );

    setSeoMeta(
      "name",
      "robots",
      privateRoute
        ? "noindex,nofollow,noarchive"
        : "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1"
    );

    setSeoMeta("property", "og:site_name", "NectarFusions");
    setSeoMeta("property", "og:type", "website");
    setSeoMeta("property", "og:title", privateRoute ? "NectarFusions" : seo.title);
    setSeoMeta(
      "property",
      "og:description",
      privateRoute
        ? "Secure NectarFusions account and order information."
        : seo.description
    );
    setSeoMeta(
      "property",
      "og:image",
      privateRoute ? `${SEO_ORIGIN}/logo.png` : imageUrl
    );
    setSeoMeta(
      "property",
      "og:url",
      privateRoute ? window.location.href : canonicalUrl
    );

    setSeoMeta("name", "twitter:card", "summary_large_image");
    setSeoMeta("name", "twitter:title", privateRoute ? "NectarFusions" : seo.title);
    setSeoMeta(
      "name",
      "twitter:description",
      privateRoute
        ? "Secure NectarFusions account and order information."
        : seo.description
    );
    setSeoMeta(
      "name",
      "twitter:image",
      privateRoute ? `${SEO_ORIGIN}/logo.png` : imageUrl
    );

    const existingCanonical = document.head.querySelector(
      'link[rel="canonical"]'
    );

    if (privateRoute) {
      existingCanonical?.remove();
    } else {
      const canonical =
        existingCanonical || document.createElement("link");

      canonical.setAttribute("rel", "canonical");
      canonical.setAttribute("href", canonicalUrl);

      if (!existingCanonical) {
        document.head.appendChild(canonical);
      }
    }

    let pageSchema = document.getElementById("nf-page-schema");

    if (privateRoute) {
      pageSchema?.remove();
    } else {
      if (!pageSchema) {
        pageSchema = document.createElement("script");
        pageSchema.id = "nf-page-schema";
        pageSchema.type = "application/ld+json";
        document.head.appendChild(pageSchema);
      }

      pageSchema.textContent = JSON.stringify({
        "@context": "https://schema.org",
        "@type": view === "about" ? "AboutPage" : "WebPage",
        name: seo.title,
        description: seo.description,
        url: canonicalUrl,
        primaryImageOfPage: {
          "@type": "ImageObject",
          url: imageUrl,
        },
        isPartOf: {
          "@id": `${SEO_ORIGIN}/#website`,
        },
        about: {
          "@id": `${SEO_ORIGIN}/#organization`,
        },
      });
    }
  }, [view, receipt?.token, marketMode]);

  useEffect(() => {
    const syncRouteFromLocation = () => {
      setMarketMode(/^\/market\/?$/.test(window.location.pathname));
      const nextView = partnerLoginFromUrl()
        ? "partnerPortal"
        : myNectarFusionsFromUrl()
          ? "myNectarFusions"
          : specialEventReturnFromUrl()
            ? "events"
            : publicViewFromUrl() || "shop";

      setView((currentView) => {
        if (currentView === nextView) return currentView;
        publicRouteSyncRef.current = true;
        return nextView;
      });
    };

    window.addEventListener("popstate", syncRouteFromLocation);

    return () =>
      window.removeEventListener("popstate", syncRouteFromLocation);
  }, []);

  /* If someone lands on /order/<token> — from their email, a bookmark, or
     just hitting refresh — pull that order straight back up. */
  useEffect(() => {
    const open = async (t) => {
      if (!t) { setReceipt(null); return; }
      try {
        const o = await api.getOrder(t);
        setReceipt({ ...o, token: t });
      } catch {
        setReceipt(null);
        setErr("That order link isn't valid. Check the link in your email, or text us.");
      }
    };
    open(tokenFromUrl());
    const onPop = () => open(tokenFromUrl());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    api.session().then(async (s) => {
      setUser(s?.user ?? null);
      if (s?.user) setIsAdmin(await api.amAdmin());
    });
    const { data } = api.onAuth(async (s) => {
      setUser(s?.user ?? null);
      setIsAdmin(s?.user ? await api.amAdmin() : false);
    });
    return () => data?.subscription?.unsubscribe();
  }, []);

  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 30000); return () => clearInterval(t); }, []);

  /* refresh the receipt so the cancel countdown comes from the server */
  useEffect(() => {
    if (!receipt?.token) return;
    api.getOrder(receipt.token).then((o) => setReceipt((r) => ({ ...r, ...o }))).catch(() => {});
  }, [tick, receipt?.token]);

  const B = cat?.bundle ?? { size: "4oz", count: 3, price: 20 };
  const sizeOf = (id) =>
    cat?.sizes?.find((s) => s.id === id) ?? { id, label: id, price: 0 };
  // Gift products have a dedicated shopping page; never treat them as regular jar sizes.
  const shopSizes = (cat?.sizes ?? []).filter((size) => !GIFT_SIZE_IDS.has(size.id) && !String(size.id).startsWith("gift-") && !BULK_SIZE_IDS.has(size.id));
  const typeName = (id) =>
    id === "undecided" ? "Decide in review" : TYPES.find((t) => t.id === id)?.name ?? "Regular";

  const spunEnabled = cat?.spunAvailability?.enabled !== false;
  const spunUnavailableMessage =
    cat?.spunAvailability?.message ||
    "Spun honey is temporarily unavailable. Warm weather can soften or melt its whipped texture.";

  const flavorAvailableForType = (flavor, sizeId, type) => {
    if (!flavor) return false;
    if (BULK_SIZE_IDS.has(sizeId)) {
      if (type !== "regular" || !isAllowedBulkFlavor(sizeId, flavor.name)) return false;
      const row = flavor.stock?.[`${sizeId}:regular`];
      return row?.in_stock === true && Number.isInteger(row.on_hand) && row.on_hand > 0;
    }
    if (TIN_SIZE_IDS.has(sizeId) || GLOBE_SIZE_IDS.has(sizeId)) {
      const row = flavor.stock?.[`${sizeId}:regular`];
      return type === "regular" && String(flavor.name).trim().toLowerCase() === "original" &&
        row?.in_stock === true && row.on_hand != null && Number.isInteger(Number(row.on_hand)) && Number(row.on_hand) > 0;
    }
    if (GIFT_SIZE_IDS.has(sizeId)) {
      if (type !== "regular" || !isAllowedGiftFlavor(sizeId, flavor.name)) return false;
      const stockRow = flavor.stock?.[`${sizeId}:regular`];
      // Explicit counted availability only; never treat a missing row as unlimited.
      return stockRow?.in_stock === true &&
        Number.isInteger(Number(stockRow.on_hand)) && Number(stockRow.on_hand) > 0;
    }
    if (type === "undecided") {
      return api.inStock(flavor, sizeId, "regular") ||
        (spunEnabled && api.inStock(flavor, sizeId, "spun"));
    }
    if (type === "spun" && !spunEnabled) return false;
    return api.inStock(flavor, sizeId, type);
  };

  const shelf = useMemo(() => {
    if (!cat) return [];

    const publicFlavors = cat.flavors.filter((f) => f.active !== false);
    const available = publicFlavors.filter((f) => flavorAvailableForType(f, pickSize, pickType));
    const unavailable = publicFlavors.filter((f) => !flavorAvailableForType(f, pickSize, pickType));

    const best = available.find((f) => f.name === cat.bestSeller);
    const orderedAvailable = best
      ? [best, ...available.filter((f) => f !== best)]
      : available;

    return [...orderedAvailable, ...unavailable];
  }, [cat, pickSize, pickType, spunEnabled]);
  const marketNormalize = (value) => String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  const marketSearching = marketMode && !marketGifts && (marketBrowse || Boolean(marketProductName.trim()));
  const marketScanMatches=(f)=>marketMode&&Boolean(marketScannedName)&&f?.active!==false&&marketNormalize(f?.name)===marketNormalize(marketScannedName);
  const marketScanAllowed=(f,sizeId,type)=>marketScanMatches(f)&&(!marketScannedLot||(marketScannedLot.flavorId===f.id&&marketScannedLot.sizeId===sizeId&&marketScannedLot.texture===type))&&["4oz","7oz","1lb"].includes(sizeId)&&["regular","spun"].includes(type)&&Boolean(f?.stock?.[`${sizeId}:${type}`]);
  const marketBearScanAllowed=(f,sizeId,type)=>(!marketBearLot||(marketBearLot.flavorId===f?.id&&marketBearLot.sizeId===sizeId&&marketBearLot.texture===type))&&marketMode&&marketGifts&&marketGiftPanel==="bears"&&Boolean(marketBearScan)&&marketNormalize(f?.name)===marketBearScan&&isAllowedGiftFlavor(sizeId,f?.name)&&type==="regular"&&Boolean(f?.stock?.[`${sizeId}:regular`]);
  const marketJarSizes = shopSizes.filter(s => ["4oz","7oz","1lb"].includes(s.id));
  const marketShelf = marketMode
    ? (marketBrowse ? shelf : marketProductName.trim() ? shelf.filter(f=>marketScannedName?marketScanMatches(f):marketNormalize(f.name).includes(marketNormalize(marketProductName))) : [])
    : shelf;
  const marketFavorites = [];
  if (marketMode && cat) {
    const seen = new Set();
    const picks = (cat.topPicks || []).filter(p=>p.active !== false).map(p=>({flavor:cat.flavors.find(f=>f.id===p.flavor_id),image:p.image_url}));
    // Use configured top picks and best seller first; never invent popularity or show inactive picks.
    const best = cat.flavors.find(f=>f.name===cat.bestSeller);
    if(best) picks.unshift({flavor:best});
    for(const pick of picks) {
      const f=pick.flavor;
      if(!f || f.active===false || seen.has(f.id) || !shopSizes.some(size=>TYPES.some(t=>flavorAvailableForType(f,size.id,t.id)))) continue;
      seen.add(f.id); marketFavorites.push({flavor:f,image:pick.image||flavorImage(f)});
      if(marketFavorites.length===3) break;
    }
  }
  const chooseMarketFavorite = (flavor) => {
    if (!flavorAvailableForType(flavor,pickSize,pickType)) {
      const available=shopSizes.flatMap(size=>TYPES.map(t=>({size,type:t.id}))).find(v=>flavorAvailableForType(flavor,v.size.id,v.type));
      if(available){setPickSize(available.size.id);setPickType(available.type);}
    }
    changeMarketQuery(flavor.name);
    window.requestAnimationFrame(()=>document.getElementById("nf-market-search")?.scrollIntoView({block:"start"}));
  };
  const browseMarketBundle = () => {
    setCartOpen(false);
    setMarketProductName("");
    setMarketScannedName("");
    setMarketScannedLot(null);
    setMarketBrowse(true);
    setPickSize(B.size);
    setPickType("regular");
    window.requestAnimationFrame(()=>document.getElementById("nf-market-results")?.scrollIntoView({block:"start"}));
  };

  const inventoryLimit = (flavorId, sizeId, type) => {
    const flavor = cat?.flavors?.find((f) => f.id === flavorId);
    if (BULK_SIZE_IDS.has(sizeId)) {
      if (type !== "regular" || !isAllowedBulkFlavor(sizeId, flavor?.name)) return 0;
      const row = flavor?.stock?.[`${sizeId}:regular`];
      return row?.in_stock === true && Number.isInteger(row.on_hand) ? Math.max(0, row.on_hand) : 0;
    }
    if (TIN_SIZE_IDS.has(sizeId) || GLOBE_SIZE_IDS.has(sizeId)) {
      const row = flavor?.stock?.[`${sizeId}:regular`];
      return type === "regular" && String(flavor?.name || "").trim().toLowerCase() === "original" &&
        row?.in_stock === true && row.on_hand != null && Number.isInteger(Number(row.on_hand)) ? Math.max(0, Number(row.on_hand)) : 0;
    }
    if (GIFT_SIZE_IDS.has(sizeId)) {
      if (!isAllowedGiftFlavor(sizeId, flavor?.name)) return 0;
      const row = flavor?.stock?.[`${sizeId}:${type}`];
      const count = Number(row?.on_hand);
      return type === "regular" && row?.in_stock === true && Number.isInteger(count)
        ? Math.max(0, count) : 0;
    }
    if (!flavor) return null;
    if (type === "undecided") return null;
    if (type === "spun" && !spunEnabled) return 0;

    const raw = api.stockCount(flavor, sizeId, type);
    if (raw === "" || raw === null || raw === undefined) return null;

    const count = Number(raw);
    return Number.isFinite(count) ? Math.max(0, count) : null;
  };

  // HOMEPAGE — TOP PICKS USE CART-ADJUSTED INVENTORY
  const topPickInventoryFor = (flavor) =>
    shopSizes.map((size) => {
      const limit = inventoryLimit(
        flavor.id,
        size.id,
        pickType
      );

      const quantityInCart = cart
        .filter(
          (item) =>
            item.flavor_id === flavor.id &&
            item.size_id === size.id &&
            item.type === pickType
        )
        .reduce(
          (total, item) =>
            total + Number(item.qty || 0),
          0
        );

      const remaining =
        limit === null
          ? null
          : Math.max(
              0,
              limit - quantityInCart
            );

      const stockAvailable =
        flavorAvailableForType(
          flavor,
          size.id,
          pickType
        );

      const available =
        stockAvailable &&
        (
          remaining === null ||
          remaining > 0
        );

      const cartLimitReached =
        stockAvailable &&
        limit !== null &&
        limit > 0 &&
        remaining === 0 &&
        quantityInCart > 0;

      return {
        id: size.id,
        label: size.label,
        price: size.price,
        limit,
        quantityInCart,
        remaining,
        stockAvailable,
        cartLimitReached,
        available,
      };
    });

  const openTopPickFlavor = (
    flavor,
    sizeInventory
  ) => {
    const selectedInventory =
      sizeInventory.find(
        (size) => size.id === pickSize
      );

    const targetInventory =
      selectedInventory?.available
        ? selectedInventory
        : sizeInventory.find(
            (size) => size.available
          );

    if (!targetInventory) {
      const allAvailableInCart =
        sizeInventory.some(
          (size) => size.cartLimitReached
        );

      setContinueAttemptKey("");
      setContinueHelp(
        allAvailableInCart
          ? `${flavor.name} is already at the available quantity in your cart.`
          : `${flavor.name} is currently sold out in every size.`
      );
      return;
    }

    const targetCartItem = cart.find(
      (item) =>
        item.flavor_id === flavor.id &&
        item.size_id === targetInventory.id &&
        item.type === pickType
    );

    const targetQuantity =
      targetCartItem?.qty ?? 0;

    if (
      targetInventory.limit !== null &&
      targetQuantity >= targetInventory.limit
    ) {
      setContinueAttemptKey("");
      setContinueHelp(
        `${flavor.name} is already at the available quantity in your cart.`
      );
      return;
    }

    if (targetInventory.id !== pickSize) {
      setPickSize(targetInventory.id);
    }

    setContinueAttemptKey("");
    setContinueHelp("");

    addJar(
      flavor,
      targetInventory.id,
      pickType
    );
  };

  const preserveShopScroll = () => {
    if (typeof window === "undefined") return;

    const active =
      typeof document !== "undefined"
        ? document.activeElement
        : null;

    const anchor =
      active instanceof Element
        ? active.closest(
            ".nf-top-card, " +
            ".nf-pick-card, " +
            ".nf-bundle-builder, " +
            ".nf-sticky-size-switcher, " +
            ".nf-type-selector-section, " +
            ".nf-cart-tray, " +
            ".nf-order-panel"
          )
        : null;

    shopScrollRestoreRef.current = {
      y: window.scrollY,
      anchor,
      top: anchor?.getBoundingClientRect().top ?? null,
    };
  };

  const addJar = (
    f,
    sizeId = pickSize,
    typeId = pickType,
    giftOptions = null
  ) => {
    const scanned = giftOptions?.marketScanned===true && (marketScanAllowed(f,sizeId,typeId)||marketBearScanAllowed(f,sizeId,typeId));
    const lot= scanned ? (marketGifts?marketBearLot:marketScannedLot) : null;
    const marketBearGift = marketMode && sizeId==="gift-bear-13oz" && giftOptions?.marketBearGift===true;
    const tin = sizeId.startsWith("gift-tin-") ? giftOptions : null;
    const globeCard = GLOBE_SIZE_IDS.has(sizeId) ? giftOptions?.globeCard : null;
    if (GLOBE_SIZE_IDS.has(sizeId) && !validGlobeCard(globeCard)) return;
    if (sizeId.startsWith("gift-tin-") && (!tin?.tinAssortment || !tin?.tinContainer)) return;
    const giftWrap = GIFT_SIZE_IDS.has(sizeId) && giftOptions?.giftWrap === true;
    const boxed = giftWrap && sizeId === "gift-bear-6oz" && giftOptions?.boxed === true;
    const giftTag = "";
    const bearPresentation = sizeId === "gift-bear-13oz" && validBearPresentation(giftOptions)
      ? {bearMug:giftOptions.bearMug,bearBow:giftOptions.bearBow,bearRibbon:giftOptions.bearRibbon} : null;
    if (!marketMode && sizeId === "gift-bear-13oz" && !bearPresentation) return;
    preserveShopScroll();
    setCartOpen(false);
    setCart((cc) => {
    const i = cc.findIndex(
      (x) =>
        x.flavor_id === f.id &&
        x.size_id === sizeId &&
        !x.pairRole &&
        x.type === typeId &&
        Boolean(x.marketScanned)===Boolean(scanned) && (x.marketLotId||null)===(lot?.id||null) &&
        (!tin || (x.tinAssortment === tin.tinAssortment && x.tinContainer === tin.tinContainer)) &&
        bearPresentationKey(x) === bearPresentationKey(bearPresentation) &&
        (x.globeCard || null) === (globeCard || null) &&
        (!GIFT_SIZE_IDS.has(sizeId) ||
          (Boolean(x.boxed) === boxed && Boolean(x.giftWrap) === giftWrap && giftTagText(x.giftTag) === giftTag))
    );
    const limit = inventoryLimit(
      f.id,
      sizeId,
      typeId
    );
    // Enforce stock across both standard and gift-packaged lines of the same SKU.
    const skuQty = cc.filter((x) =>
      x.flavor_id === f.id && x.size_id === sizeId && x.type === typeId
    ).reduce((sum, x) => sum + x.qty, 0);

    if (!scanned && limit !== null && skuQty >= limit) return cc;
    if (scanned && i>=0 && cc[i].qty>=99) return cc;

    if (i > -1) {
      const n = [...cc];
      n[i] = { ...n[i], qty: n[i].qty + 1 };
      return n;
    }

    return [...cc, {
      flavor_id: f.id,
      flavor: f.name,
      hex: f.hex,
      size_id: sizeId,
      type: typeId,
      qty: 1,
      ...(GIFT_SIZE_IDS.has(sizeId) ? { giftWrap, giftTag, boxed } : {}),
      ...(tin ? {tinAssortment:tin.tinAssortment,tinContainer:tin.tinContainer} : {}),
      ...(bearPresentation || {}),
      ...(globeCard ? {globeCard} : {}),
      ...(scanned?{marketScanned:true}:{}),
      ...(lot?{marketLotId:lot.id,marketLotCode:lot.code}:{}),
      ...(marketBearGift?{marketBearGift:true}:{}),
    }];
    });
  };

  const giftInventory = (() => {
    return Object.fromEntries([...GIFT_VARIANTS, ...TIN_VARIANTS, ...GLOBE_VARIANTS].map(({ key, sizeId, flavorName }) => {
      const size = cat?.sizes?.find((s) => s.id === sizeId);
      const flavor = cat?.flavors?.find(
        (f) => f.active !== false && String(f.name).trim().toLowerCase() === flavorName
      );
      const stock = flavor?.stock?.[`${sizeId}:regular`];
      const remainingInCart = cart.filter(
        (item) => item.size_id === sizeId && item.flavor_id === flavor?.id && item.type === "regular"
      ).reduce((total, item) => total + item.qty, 0);
      // A numeric count is mandatory for gifts; NULL is never treated as unlimited.
      const onHand = stock?.on_hand;
      const counted = onHand != null && Number.isInteger(Number(onHand)) && Number(onHand) >= 0;
      const available = Boolean(size && flavor && stock?.in_stock === true && counted && onHand > remainingInCart);
      return [key, {
        available,
        remaining: counted ? Math.max(0, onHand - remainingInCart) : 0,
        price: size?.price ?? null,
      }];
    }));
  })();

  const changeBearPair = (lines, delta) => {
    const components = [["raw", "original"], ["cranberry", "wild cranberry"]].map(([role, name]) => ({
      role, flavor: cat.flavors.find((f) => f.active !== false && f.name.trim().toLowerCase() === name)
    }));
    const size = "gift-bear-6oz";
    if (delta > 0 && components.some(({ flavor }) => {
      if (!flavor || !flavorAvailableForType(flavor, size, "regular")) return true;
      const used = lines.filter((x) => x.flavor_id === flavor.id && x.size_id === size && x.type === "regular")
        .reduce((sum, x) => sum + x.qty, 0);
      return used + delta > inventoryLimit(flavor.id, size, "regular");
    })) return lines;
    const result = lines.map((x) => x.pairRole ? { ...x, qty: x.qty + delta } : x);
    if (delta > 0) {
      for (const {role, flavor} of components) {
        if (!result.some((x) => x.pairRole === role)) {
          result.push({pairRole: role, flavor_id: flavor.id, flavor: flavor.name, hex: flavor.hex,
            size_id: size, type: "regular", qty: delta});
        }
      }
    }
    return result.filter((x) => x.qty > 0);
  };

  const addGiftToCart = (giftKey, giftOptions = null) => {
    if (giftKey === "bearPair") {
      if (!giftInventory.bear6.available || !giftInventory.bear6cranberry.available) return;
      setCart((lines) => changeBearPair(lines, 1));
    } else {
    const gift = [...GIFT_VARIANTS, ...TIN_VARIANTS, ...GLOBE_VARIANTS].find((variant) => variant.key === giftKey);
    if (!gift || !giftInventory[giftKey]?.available) return;
    if (TIN_SIZE_IDS.has(gift.sizeId) && (giftOptions?.tinAssortment !== "Holiday Honey Assortment" || !["2 oz glass hexagon jars", "2 oz plastic bears"].includes(giftOptions?.tinContainer))) return;
    if (gift.sizeId === "gift-bear-13oz" && (!validBearPresentation(giftOptions) || Number(giftInventory[giftKey].price)!==35)) return;
    if (GLOBE_SIZE_IDS.has(gift.sizeId) && (!validGlobeCard(giftOptions?.globeCard) || Number(giftInventory[giftKey].price)!==20)) return;
    const flavor = cat?.flavors?.find(
      (f) => f.active !== false && String(f.name).trim().toLowerCase() === gift.flavorName
    );
    if (!flavor) return;
    addJar(flavor, gift.sizeId, "regular", giftOptions);
    }
    setErr(null);
    pushHome();
    setView("shop");
    setCheckoutOpen(false);
    window.setTimeout(() => setCartOpen(true), 80);
  };

  const addBulkToCart = (sizeId, flavorId, selectedInfusion = null) => {
    const flavor = cat?.flavors?.find((f) => f.id === flavorId);
    if (!flavor || !isAllowedBulkFlavor(sizeId, flavor.name)) return;
    if (!cat?.sizes?.some((size) => size.id === sizeId)) return;
    const isInfused = sizeId === "bulk-6lb-infused";
    const selected = String(selectedInfusion || "").trim();
    if (isInfused && (
      !BULK_FEATURED_FLAVORS.includes(selected) ||
      !cat?.flavors?.some((f) => f.active !== false && String(f.name || "").trim() === selected)
    )) return;
    if (!isInfused && flavor.active === false) return;
    const limit = inventoryLimit(flavorId, sizeId, "regular");
    const total = cart.filter((line) => line.flavor_id === flavorId && line.size_id === sizeId && line.type === "regular")
      .reduce((n, line) => n + line.qty, 0);
    if (limit < 1 || total >= limit) return;
    if (isInfused) {
      // Distinct flavor choices stay distinct in the cart but are aggregated
      // by SKU at the server: one three-jar stock row, never five x three.
      setCart((current) => {
        const quantity = current.filter((line) => line.flavor_id === flavorId && line.size_id === sizeId && line.type === "regular")
          .reduce((n, line) => n + line.qty, 0);
        if (quantity >= limit) return current;
        const i = current.findIndex((line) => line.flavor_id === flavorId && line.size_id === sizeId
          && line.type === "regular" && line.bulkFlavorName === selected);
        if (i >= 0) return current.map((line, index) => index === i ? { ...line, qty: line.qty + 1 } : line);
        return [...current, {
          flavor_id: flavorId, flavor: `${selected} (Infused)`,
          bulkFlavorName: selected, hex: flavor.hex,
          size_id: sizeId, type: "regular", qty: 1,
        }];
      });
    } else {
      addJar(flavor, sizeId, "regular");
    }
    setErr(null);
    setMethod(null);
    setSlot(null);
    pushHome();
    setView("shop");
    setCheckoutOpen(false);
    window.setTimeout(() => setCartOpen(true), 80);
  };

  const chooseCartItemType = (index, nextType) => {
    const item = cart[index];
    if (!item) return;
    if (GIFT_SIZE_IDS.has(item.size_id) || TIN_SIZE_IDS.has(item.size_id) || GLOBE_SIZE_IDS.has(item.size_id) || BULK_SIZE_IDS.has(item.size_id)) return; // dedicated SKUs are regular texture only

    if (nextType === "spun" && !spunEnabled) {
      setTypeNotice(spunUnavailableMessage);
      return;
    }

    const flavor = cat?.flavors?.find((f) => f.id === item.flavor_id);
    const limit = inventoryLimit(item.flavor_id, item.size_id, nextType);
    const available = flavorAvailableForType(flavor, item.size_id, nextType);

    if (!available || (limit !== null && limit < item.qty)) {
      setTypeNotice(
        `${item.flavor} is not currently available as ${typeName(nextType)} in ${sizeOf(item.size_id).label}. ` +
        "Choose the other texture or return to the flavor list."
      );
      return;
    }

    setTypeNotice("");
    setCart((current) =>
      current.map((cartItem, itemIndex) =>
        itemIndex === index ? { ...cartItem, type: nextType } : cartItem
      )
    );
  };

  const bump = (i, d) => {
    preserveShopScroll();
    setCart((cc) => {
      const item = cc[i];
      if (!item) return cc;
      if (item.pairRole) return changeBearPair(cc, d);

        const limit = inventoryLimit(item.flavor_id, item.size_id, item.type);
        const nextQty = item.qty + d;
        const totalForSku = cc.filter((x) =>
          x.flavor_id === item.flavor_id && x.size_id === item.size_id && x.type === item.type
        ).reduce((sum, x) => sum + x.qty, 0);

        if (d > 0 && (((!item.marketScanned||item.size_id.startsWith("gift-")) && limit !== null && totalForSku + d > limit)||(item.marketScanned&&nextQty>99))) return cc;

      return cc
        .map((x, j) => j === i ? { ...x, qty: nextQty } : x)
        .filter((x) => x.qty > 0);
    });
  };

  /* Preview only. place_order recomputes this server-side and its answer wins. */
  const price = useMemo(() => {
    if (!cat) return { sub: 0, saved: 0, bundles: 0, jars: 0 };
    const jars = cart.filter((x) => x.size_id === B.size).reduce((s, x) => s + x.qty, 0);
    const bundles = Math.floor(jars / B.count);
    const loose = jars - bundles * B.count;
    const unitPrice = (x) => x.pairRole === "raw" ? 19.50 : x.pairRole === "cranberry" ? 19.49 : x.boxed ? 28.99 : sizeOf(x.size_id).price;
    const sub = bundles * B.price + loose * sizeOf(B.size).price +
      cart.filter((x) => x.size_id !== B.size).reduce((s, x) => s + x.qty * unitPrice(x), 0);
    const full = cart.reduce((s, x) => s + x.qty * unitPrice(x), 0);
    return { sub, saved: full - sub, bundles, jars };
  }, [cart, cat, B.size, B.count, B.price]);

  const zone = cat?.zones?.find((z) => z.zips.includes(zip.trim()));
  const subZone = cat?.zones?.find((z) => z.zips.includes(subZip.trim()));
  const outOfArea = method === "delivery" && zip.trim().length === 5 && !zone;
  const shipsFree = !!cat && (cart.some((item) => item.boxed || item.pairRole || TIN_SIZE_IDS.has(item.size_id) || GLOBE_SIZE_IDS.has(item.size_id)) || price.sub >= cat.shipFreeOver);
  const toShip = cat ? Math.max(0, cat.shipFreeOver - price.sub) : 0;
  const shippingZipValid = /^(48|49)\d{3}$/.test(zip.trim());
  const shipFee = cat && !shipsFree ? cat.shipFlatFee : 0;
  const fee = marketMode ? 0 : method === "ship" ? shipFee
    : method === "delivery" && zone ? (price.sub >= zone.freeOver ? 0 : zone.fee) : 0;
  const belowMin = method === "delivery" && zone && price.sub < zone.minimum;
  const hasBulkCart = cart.some((line) => BULK_SIZE_IDS.has(line.size_id));
  const eligible6 = cart.filter((line) => line.size_id.startsWith("bulk-6lb-")).reduce((n,line) => n + line.qty, 0);
  const returned6 = method !== "ship" ? Math.min(eligible6, Math.max(0, Number(jarReturnRequest.sixLb) || 0)) : 0;
  const estimatedJarCredit = returned6 * 4;
  const total = Math.max(0, price.sub + fee - estimatedJarCredit); // nf-jar-return-immediate-v2

  const checkoutBaseCents = Math.max(
    0,
    Math.round(total * 100)
  );
  const checkoutQuoteMatches =
    Number(checkoutQuote?.base_cents) === checkoutBaseCents;
  const checkoutServiceFeeCents =
    checkoutQuoteMatches
      ? Number(checkoutQuote.service_fee_cents || 0)
      : null;
  const checkoutServiceFee =
    checkoutServiceFeeCents === null
      ? null
      : checkoutServiceFeeCents / 100;
  const checkoutTotal =
    checkoutQuoteMatches
      ? Number(checkoutQuote.total_cents) / 100
      : total;

  useEffect(() => {
    let cancelled = false;

    if (cart.length === 0 || checkoutBaseCents <= 0) {
      setCheckoutQuote(null);
      setCheckoutQuoteError("");
      return undefined;
    }

    setCheckoutQuote((current) =>
      Number(current?.base_cents) === checkoutBaseCents
        ? current
        : null
    );
    setCheckoutQuoteError("");

    api.checkoutFeeQuote(checkoutBaseCents)
      .then((quote) => {
        if (cancelled) return;
        setCheckoutQuote(quote);
      })
      .catch((quoteError) => {
        if (cancelled) return;
        setCheckoutQuote(null);
        setCheckoutQuoteError(
          quoteError?.message ||
          "The final secure checkout total could not be calculated."
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    checkoutBaseCents,
    cart.length,
    checkoutQuoteRefresh,
  ]);

  const delivery =
    zone && cat
      ? deliveryAvailability(zone, cat.blockedDates ?? [])
      : {
          slots: [],
          sameDayClosed: false,
          nextAvailable: null,
          cutoffMinutes: 0,
          leadMinutes: DEFAULT_SAME_DAY_LEAD_MINUTES,
        };
  const slots = delivery.slots;
  const deliverySlotKeys = slots.map(iso).join("|");
  const sameDayRuleLabel =
    zone?.same_day_ok === true
      ? `Same-day orders close at ${clockLabel(delivery.cutoffMinutes)} · ${leadTimeLabel(delivery.leadMinutes)} notice`
      : zone?.cutoff_label;

  useEffect(() => {
    setSlot(method === "ship" ? { kind: "ship" } : method === "market" && marketMode && marketEntry ? { kind:"market", m:marketEntry } : null);
  }, [method, zone?.id, marketMode, marketEntry?.id]);
  useEffect(() => {
    if (marketMode && marketEntry) setMethod("market");
  }, [marketMode, marketEntry?.id]);
  useEffect(() => {
    if (marketMode && view === "shop") window.scrollTo(0,0);
  }, [marketMode, view]);

  useEffect(() => {
    if (method !== "delivery" || slot?.kind !== "delivery") return;
    if (deliverySlotKeys.split("|").filter(Boolean).includes(iso(slot.date))) return;

    setSlot(null);
    setReviewOpen(false);
    setContinueHelp(
      "That delivery window has closed. Choose the next available delivery date."
    );
  }, [tick, method, zone?.id, deliverySlotKeys, slot?.kind, slot?.date]);

  useEffect(() => {
    if (view === "admin" || typeof window === "undefined") return undefined;
    if (!("IntersectionObserver" in window)) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;

    const root = document.querySelector(".nf");
    if (!root) return undefined;

    const selectors = [
      ".nf-modern-hero-grid",
      ".nf-modern-trust-item",
      ".nf-promo-card",
      ".nf-section-row",
      ".nf-top-card",
      ".nf-bundle-builder",
      ".nf-pick-card",
      ".nf-fulfillment-section",
      "#order-details-section",
      ".nf-about-image",
      ".nf-about-copy",
      ".nf-page-heading",
      ".nf-difference-intro",
      ".nf-story-family-statement",
      ".nf-find-card",
      ".nf-help-card",
      ".nf-club-intro",
      ".nf-club-benefits",
      ".nf-club-section-title",
      ".nf-club-preferences",
      ".nf-difference-section",
      ".nf-story-gallery",
      ".nf-find-markets",
      ".nf-find-contact",
      ".nf-help-hero",
      ".nf-help-option",
      ".nf-help-form",
      ".nf-help-contact",
      ".nf-help-faq",
      ".pol > *",
      ".nf-final-review",
    ];

    root.classList.add("nf-animations-ready");

    const revealOnce = (element) => {
      if (element.dataset.nfRevealComplete === "true") return;
      element.classList.add("nf-reveal-visible");
      element.dataset.nfRevealComplete = "true";
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          revealOnce(entry.target);
          observer.unobserve(entry.target);
        });
      },
      {
        threshold: 0.08,
        rootMargin: "0px 0px -4% 0px",
      }
    );

    const elements = [...document.querySelectorAll(selectors.join(","))];
    const timers = [];

    elements.forEach((element, index) => {
      element.classList.add("nf-reveal");
      element.style.setProperty("--nf-reveal-delay", `${Math.min((index % 4) * 45, 135)}ms`);

      if (element.dataset.nfRevealComplete === "true") {
        element.classList.add("nf-reveal-visible");
        return;
      }

      const isHero = element.matches(".nf-modern-hero-grid");
      const isPromo = element.matches(".nf-bundle-promo-card, .nf-drizzle-promo-card");

      if (isHero) {
        const timer = window.setTimeout(() => {
          window.requestAnimationFrame(() => revealOnce(element));
        }, 120);
        timers.push(timer);
        return;
      }

      if (isPromo) {
        observer.observe(element);
        return;
      }

      const rect = element.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92) {
        revealOnce(element);
      } else {
        observer.observe(element);
      }
    });

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      observer.disconnect();
    };
  }, [view, Boolean(cat), Boolean(receipt)]);


  if (boot) {
    return <div className="nf"><style>{CSS}</style>
      <div className="nf-wrap" style={{ paddingTop: 80 }}>
        <div className="err">Couldn&rsquo;t reach the database.<br />{boot}</div>
      </div></div>;
  }
  if (!cat) {
    return <div className="nf"><style>{CSS}</style>
      <div className="nf-wrap" style={{ paddingTop: 100, textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}><Logo size={70} /></div>
        <div className="nf-loading-brand">NectarFusions</div>
        <div className="nf-loading-tagline">Nature&rsquo;s Happiness | Honey Infused</div>
      </div></div>;
  }

  const missing = [];
  if (slot) {
    if (!cust.name.trim()) missing.push("your name");
    if (!cust.phone.trim()) missing.push("a phone number");
    if (!cust.email.trim()) missing.push("an email");
    if (method !== "market") {
      if (!cust.address.trim()) missing.push("an address");
      if (!cust.city.trim()) missing.push("a city");
      if (zip.length !== 5) missing.push("a ZIP code");
      else if (method === "ship" && !shippingZipValid) missing.push("a Michigan ZIP code");
    }
  }
  const canPlace = cart.length && slot && !missing.length && !belowMin && !busy && !(hasBulkCart && method === "ship");
  const unresolvedTypeItems = cart.filter((item) => item.type === "undecided");
  const unavailableTypeItems = cart.filter((item) => {
    if (item.type === "undecided") return false;
    const flavor = cat.flavors.find((f) => f.id === item.flavor_id);
    if(marketMode&&item.marketScanned&&!item.size_id.startsWith("gift-"))return !flavor||flavor.active===false||!["4oz","7oz","1lb"].includes(item.size_id)||!["regular","spun"].includes(item.type)||!flavor.stock?.[`${item.size_id}:${item.type}`];
    const limit = inventoryLimit(item.flavor_id, item.size_id, item.type);
    const totalForSku = cart.filter((x) =>
      x.flavor_id === item.flavor_id && x.size_id === item.size_id && x.type === item.type
    ).reduce((sum, x) => sum + x.qty, 0);
    return !flavorAvailableForType(flavor, item.size_id, item.type) ||
      (limit !== null && limit < totalForSku);
  });
  const checkoutQuoteReady =
    checkoutQuoteMatches && !checkoutQuoteError;
  const canSubmitOrder =
    canPlace &&
    unresolvedTypeItems.length === 0 &&
    unavailableTypeItems.length === 0 &&
    checkoutQuoteReady;

  const giftPackagingNotes = cart.filter(item => item.size_id === "gift-bear-13oz" && validBearPresentation(item) || GIFT_SIZE_IDS.has(item.size_id) && item.boxed)
    .map(item => item.size_id === "gift-bear-13oz"
      ? `HOLIDAY BEAR GIFT: ${item.qty} x 13 oz Raw Michigan Honey Bear; ${bearPresentationLabel(item)}; gift wrapped.`
      : `GIFT PACKAGING: ${item.qty} x ${sizeOf(item.size_id).label} / ${item.flavor}; include 1 gift box and 1 wooden honey dipper per bear.`).join("\n");
  const jarReturnNotes = estimatedJarCredit > 0
    ? `JAR RETURN PROMISE: ${returned6} x original NectarFusions 6 lb half-gallon jar(s) due at handoff. ` +
      `Immediate $${estimatedJarCredit.toFixed(2)} discount applied. If not returned, $4 per missing jar is owed.`
    : "";
  const bulkFlavorNotes = cart.filter((line) => line.size_id === "bulk-6lb-infused" && line.bulkFlavorName)
    .map((line) => `BULK INFUSED FLAVOR: ${line.qty} x 6 lb half-gallon, ${line.bulkFlavorName}.`)
    .join("\n");
  const marketCheckoutNote = marketMode && marketEntry && method === "market" && slot?.kind === "market" && slot.m.id === marketEntry.id ? "[NF_IN_PERSON_MARKET]" : "";
  const tinNotes = cart.filter(item => TIN_SIZE_IDS.has(item.size_id))
    .map(item => `HOLIDAY TIN: ${item.qty} x ${sizeOf(item.size_id).label}; ${item.tinContainer}; each includes Cinnamon, Lemon, Madagascar Vanilla, Original Raw Michigan Honey and one wooden dipper.`).join("\n");
  const globeNotes=cart.filter(item=>GLOBE_SIZE_IDS.has(item.size_id)).map(item=>`SNOW GLOBE GIFT: ${item.qty} x ${sizeOf(item.size_id).label}; ${item.globeCard} card; 5.5 oz honey, gift wrapped.`).join("\n");
  const fullOrderNotes = [cust.notes?.trim(), giftPackagingNotes, tinNotes, globeNotes, bulkFlavorNotes, jarReturnNotes, marketCheckoutNote].filter(Boolean).join("\n\n");

  async function submit() {
    if (hasBulkCart && method === "ship") {
      setErr("6 lb half-gallon honey is available for Market Pickup or eligible Local Delivery only.");
      return;
    }
    if (!canSubmitOrder) {
      setTypeNotice(
        unresolvedTypeItems.length
          ? "Choose Regular or Spun for every undecided jar before placing your order."
          : "One or more selected textures are no longer available. Please update those jars."
      );
      return;
    }

    if (method === "delivery" && zone && slot?.kind === "delivery") {
      const currentDelivery = deliveryAvailability(
        zone,
        cat.blockedDates ?? []
      );
      const selectedDay = iso(slot.date);
      const stillAvailable = currentDelivery.slots.some(
        (availableDay) => iso(availableDay) === selectedDay
      );

      if (!stillAvailable) {
        setReviewOpen(false);
        setSlot(null);
        setErr(
          "That delivery window has closed. Please choose the next available delivery date."
        );
        return;
      }
    }

    setBusy(true); setErr(null);
    try {
      // The DB accepts one SKU quantity per line, while packaging is saved in order notes.
      const combinedItems = Array.from(cart.reduce((map, item) => {
        const key = `${item.flavor_id}|${item.size_id}|${item.type}|${Boolean(item.boxed)}|${item.pairRole || ""}|${item.tinAssortment || ""}|${item.tinContainer || ""}|${bearPresentationKey(item)}|${item.globeCard || ""}`;
        const existing = map.get(key);
        if (existing) existing.qty += item.qty;
        else map.set(key, {
          flavor_id: item.flavor_id, size_id: item.size_id, type: item.type, qty: item.qty, ...(item.boxed ? { gift_box: true } : {}), ...(item.pairRole ? { bear_pair: item.pairRole } : {}), ...(item.tinAssortment ? {tin_assortment: item.tinAssortment, tin_container: item.tinContainer} : {}), ...(validBearPresentation(item) ? {bear_mug:item.bearMug,bear_bow:item.bearBow,bear_ribbon:item.bearRibbon} : {}), ...(GLOBE_SIZE_IDS.has(item.size_id) ? {globe_card:item.globeCard} : {}),
        });
        return map;
      }, new Map()).values());
      const r = await api.placeOrder({
        items: combinedItems,
        jarReturnCount: returned6, // nf-jar-return-immediate-v2: verified server-side
        method, name: cust.name, phone: cust.phone, email: cust.email,
        address: cust.address || null, city: cust.city || null, notes: fullOrderNotes || null,
        zip: method !== "market" ? zip : null,
        day: slot.kind === "delivery" ? iso(slot.date) : null,
        marketDateId: slot.kind === "market" ? slot.m.id : null,
      });
      // The order is now safely stored. Send the customer directly
      // to Square instead of showing a separate payment-required page.
      try {
        const paymentUrl = await api.payLink(r.token);
        window.location.assign(paymentUrl);
        return;
      } catch (paymentError) {
        // The order already exists, so never let the customer accidentally
        // create a duplicate order if Square is temporarily unavailable.
        // Fall back to the saved order page only as an error-recovery path.
        pushOrderUrl(r.token);

        const full = await api.getOrderWithRetry(r.token);
        setReceipt({
          ...full,
          token: r.token,
          email: cust.email,
          address: cust.address,
          city: cust.city,
          zip,
        });

        setCart([]);
        setSlot(null);
        setMethod(null);
        setZip("");
        setCtaOff(false);
        setReviewOpen(false);
        setCheckoutOpen(false);
        setCartOpen(false);

        reload();

        setErr(
          "Your order was saved, but Square checkout could not open automatically. Please use the payment button below."
        );

        setBusy(false);
        return;
      }
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  async function pay() {
    setBusy(true); setErr(null);
    try {
      const url = receipt.pay_url || await api.payLink(receipt.token);
      window.location.href = url;   // hand off to Square's hosted checkout
    } catch (e) { setErr(e.message); setBusy(false); }
  }

  async function kill() {
    if (!confirm(`Cancel order #${receipt.order_no}?`)) return;
    setBusy(true); setErr(null);
    try {
      await api.cancelOrder(receipt.token);
      setReceipt({ ...receipt, status: "cancelled" });
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  async function replaceFlavor(orderItemId, newFlavorId) {
    setBusy(true); setErr(null);
    try {
      const updated = await api.replaceOrderFlavor(receipt.token, orderItemId, newFlavorId);
      setReceipt((current) => ({ ...current, ...updated, token: current.token }));
      reload();
      return updated;
    } catch (e) {
      setErr(e.message);
      throw e;
    } finally { setBusy(false); }
  }

  const cartCount = cart.reduce((sum, item) => sum + Number(item.qty || 0), 0);
  const marketCartCount=cart.reduce((sum,item)=>sum+(item.pairRole==="cranberry"?0:Number(item.qty||0)),0);
  const marketHome=()=>{setMarketScannedLot(null);setMarketBearLot(null);setMarketGifts(false);setMarketGiftPanel("");setMarketBearSize("");setMarketBearFlavor("");setMarketBearScan("");setMarketBearScanMode(false);setMarketBrowse(false);setMarketProductName("");setMarketScannedName("");setMarketSearchVersion(v=>v+1);setCartOpen(false);setCheckoutOpen(false);setErr(null);window.scrollTo(0,0);};
  const openMarketCart=()=>{setMarketBearScanMode(false);setCheckoutOpen(false);setCartOpen(true);};
  const marketGiftFinish=()=>{setMarketBearScanMode(false);setCartOpen(true);setCheckoutOpen(false);};


  const scrollToOrderStep = (id) => {
    setCartOpen(false);
    setCheckoutOpen(true);
    window.requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  };

  const guideContinue = (key, sectionId, message) => {
    if (continueAttemptKey === key) {
      setContinueHelp(message);
    } else {
      setContinueAttemptKey(key);
      setContinueHelp("");
    }
    scrollToOrderStep(sectionId);
  };

  const startMarketCheckout = async () => {
    if(marketCheckoutLock.current || busy || !cart.length)return;
    if(marketStatus==="loading"){setErr("Checking market availability. Please try again in a moment.");return;}
    if(marketStatus==="error"){setErr("Market availability could not be checked. Please refresh and try again.");return;}
    if(activeMarkets.length>1&&!marketEntry){setErr("Choose your current market before paying.");return;}
    if(unresolvedTypeItems.length||unavailableTypeItems.length){setErr("Please update unavailable items in your cart before paying.");return;}
    if(!checkoutQuoteReady){setErr("Your total is still being calculated. Please try again.");return;}
    const items=cart.map(x=>({flavor_id:x.flavor_id,size_id:x.size_id,type:x.type,qty:x.qty,...(x.boxed?{gift_box:true}:{}),...(x.pairRole?{bear_pair:x.pairRole}:{}),...(x.tinAssortment?{tin_assortment:x.tinAssortment,tin_container:x.tinContainer}:{}),...(x.marketScanned&&!x.size_id.startsWith("gift-")?{market_scanned:true}:{}),...(x.marketBearGift?{market_bear_gift:true}:{}),...(x.marketLotId?{lot_id:x.marketLotId}:{})}));
    const marketDateId=marketEntry?.id||null;
    const key=JSON.stringify({items,marketDateId});
    if(marketCheckoutAttempt.current?.key!==key)marketCheckoutAttempt.current={key,id:crypto.randomUUID()};
    marketCheckoutLock.current=true;setBusy(true);setErr(null);setCheckoutOpen(false);
    try{
      const response=await fetch("/.netlify/functions/market-direct-checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({items,marketDateId,requestId:marketCheckoutAttempt.current.id})});
      const data=await response.json();
      if(data.url){window.location.assign(data.url);return;}
      if(data.token){window.location.assign("/order/"+encodeURIComponent(data.token));return;}
      throw new Error(data.error||"Unable to open Square. Please try again.");
    }catch(e){setErr(e.message);setBusy(false);marketCheckoutLock.current=false;}
  };
  const startCheckout = () => {
    if(marketMode){void startMarketCheckout();return;}
    setContinueAttemptKey("");
    setContinueHelp("");
    setCartOpen(false);
    setCheckoutOpen(true);
  };

  const continueOrder = () => {
    if (!method) {
      guideContinue(
        "method",
        "order-method-section",
        hasBulkCart
           ? "Choose Market Pickup or Local Delivery to continue."
           : "Choose Market Pickup, Local Delivery, or Shipping to continue."
      );
      return;
    }

    if (!slot) {
      guideContinue(
        "slot",
        "order-method-section",
        method === "market"
          ? "Select an available market and pickup date to continue."
          : hasBulkCart
             ? "Select an available local pickup or delivery option to continue."
             : "Select an available delivery or shipping option to continue."
      );
      return;
    }

    if (belowMin) {
      setContinueAttemptKey("minimum");
      setContinueHelp("");
      setDeliveryWarningDismissedAt(null);
      setCartOpen(true);
      return;
    }

    if (missing.length) {
      guideContinue(
        "details",
        "order-details-section",
        "Complete the highlighted required contact fields to continue."
      );
      return;
    }

    setContinueAttemptKey("");
    setContinueHelp("");
    setCartOpen(false);
    setReviewOpen(true);
  };

  const runSiteSearch = () => {
    const query = String(siteSearchRef.current?.value || "").trim().toLowerCase();
    setSiteSearchHelp("");

    if (!query) {
      setSiteSearchHelp("Type what you are looking for, such as markets, delivery, ingredients, Honey Club, or order help.");
      return;
    }

    const orderNumber = query.replace(/^#/, "").trim();
    if (/^\d{3,12}$/.test(orderNumber)) {
      setSearchedOrderNo(orderNumber);
      setView("help");
      setMenuOpen(false);
      if (siteSearchRef.current) siteSearchRef.current.value = "";
      return;
    }

    const routes = [
      { terms: ["private label", "white label", "custom label", "custom branding", "corporate gifts", "business gifts"], view: "businessGifts" },
      { terms: ["holiday gifts", "holiday honey", "christmas gift", "christmas gifts", "gift set", "gift sets", "gifting", "gift", "gifts", "present", "presents"], view: "gifts" },
      {
        terms: [
          "wholesale", "wholesaler", "partner", "partners", "partnership", "partnerships",
          "work together", "work with us", "retail partner", "stock our honey", "sell nectarfusions",
        ],
        view: "partner",
      },
      { terms: ["market", "markets", "near me", "store", "stores", "retail", "find us", "location"], view: "find" },
      { terms: ["about", "story", "difference", "quality", "ingredients", "raw", "unfiltered", "michigan"], view: "about" },
      { terms: ["review", "reviews", "testimonial", "testimonials", "feedback", "buzz", "rate", "rating"], view: "reviews" },
      { terms: ["event", "events", "wedding", "weddings", "shower", "party", "parties", "corporate", "favors", "favours"], view: "events" },
      { terms: ["help", "order help", "faq", "frequently asked", "cancel", "skip", "special request", "contact support"], view: "help" },
      { terms: ["club", "membership", "subscription", "subscribe", "bonus jar"], view: "subscribe" },
      { terms: ["policy", "policies", "privacy", "terms", "refund"], view: "policy" },
      { terms: ["shop", "honey", "flavor", "flavors", "order", "4 oz", "7 oz", "1 lb"], view: "shop" },
    ];

    const match = routes.find((route) => route.terms.some((term) => query.includes(term)));
    if (match) {
      setView(match.view);
      setMenuOpen(false);
      if (siteSearchRef.current) siteSearchRef.current.value = "";
      return;
    }

    setSiteSearchHelp("We couldn’t find that. Try markets, delivery, ingredients, Honey Club, flavors, policies, or order help.");
  };

  const Header = ({ eyebrow, title, right, big }) => {
    const visibleCartCount =
      view === "partnerPortal" ? partnerCartCount : cartCount;

    const brand = (
      <button
        type="button"
        className="nf-modern-brand nf-modern-brand-button"
        onClick={() => { setView("shop"); setMenuOpen(false); }}
        aria-label="NectarFusions home"
      >
        <Logo size={50} />
        <span className="nf-brand-copy">
          <span className="nf-brand-wordmark">Nectar<span>Fusions</span></span>
          <span className="nf-nav-tagline">Nature&rsquo;s Happiness | Honey Infused</span>
        </span>
      </button>
    );

    return (
      <>
        <header className="nf-modern-nav">
          <div className="nf-wrap nf-modern-nav-inner">
            {brand}

            <div className="nf-nav-actions">
              <button
                type="button"
                className="nf-menu-button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-expanded={menuOpen}
                aria-label="Open navigation menu"
              >
                <span />
                <span />
                <span />
              </button>

              <button
                type="button"
                className="nf-cart-button"
                onClick={() => {
                  if (view === "partnerPortal") {
                    window.dispatchEvent(
                      new CustomEvent("nf-open-partner-cart")
                    );
                    return;
                  }

                  setCartTrayDismissed(false);
                  setCartSummaryCompact(false);
                  setCheckoutOpen(false);

                  if (view !== "shop") {
                    setView("shop");
                    window.requestAnimationFrame(() => setCartOpen(true));
                  } else {
                    setCartOpen(true);
                  }
                }}
                aria-label={`Open cart with ${visibleCartCount} item${visibleCartCount === 1 ? "" : "s"}`}
                title="Your cart"
              >
                <svg width="23" height="23" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 1.9-1.4L21 7H6"
                    stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="10" cy="20" r="1.35" fill="currentColor" />
                  <circle cx="18" cy="20" r="1.35" fill="currentColor" />
                </svg>
                <span className={`nf-cart-badge ${visibleCartCount === 0 ? "empty" : ""}`}>
                  {visibleCartCount}
                </span>
              </button>

              <button
                className="nf-admin-gear"
                onClick={() => {
                  setMenuOpen(false);
                  setAccountMenuOpen(true);
                }}
                aria-label="Account login"
                title="Account login"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="8" r="3.4" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M5.5 20c.8-4 3-6 6.5-6s5.7 2 6.5 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>

              <button
                className="nf-admin-gear"
                onClick={() => setView(isAdmin ? "admin" : "login")}
                aria-label="Admin"
                title="Admin"
              >
                ⚙
              </button>
            </div>

            <div className={`nf-modern-links ${menuOpen ? "open" : ""}`} onClick={() => setMenuOpen(false)}>
              {right}
            </div>
          </div>
        </header>

        {accountMenuOpen && (
          <div
            role="presentation"
            onClick={() => setAccountMenuOpen(false)}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 1400,
              display: "grid",
              placeItems: "center",
              padding: 20,
              background: "rgba(27,16,5,.58)",
              backdropFilter: "blur(4px)",
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="nf-account-choice-title"
              onClick={(event) => event.stopPropagation()}
              style={{
                width: "min(560px, 100%)",
                padding: "28px",
                borderRadius: 22,
                border: "1px solid #E5D7C3",
                background: "#FFFCF7",
                boxShadow: "0 28px 80px rgba(27,16,5,.28)",
              }}
            >
              <div className="nf-modern-kicker">Account Access</div>
              <h2
                id="nf-account-choice-title"
                style={{
                  margin: "8px 0 6px",
                  fontFamily: "'Bebas Neue', Impact, sans-serif",
                  fontSize: 42,
                  lineHeight: .95,
                  color: c.cocoa,
                }}
              >
                Where are you signing in?
              </h2>
              <p style={{ margin: "0 0 20px", color: c.brown, fontSize: 14, lineHeight: 1.65 }}>
                Choose the account that matches how you use NectarFusions.
              </p>

              <div style={{ display: "grid", gap: 12 }}>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    pushMyNectarFusionsUrl();
                    setView("myNectarFusions");
                  }}
                  style={{
                    width: "100%",
                    padding: "17px 18px",
                    textAlign: "left",
                    display: "grid",
                    gridTemplateColumns: "44px minmax(0,1fr)",
                    gap: 13,
                    alignItems: "center",
                    background: "#FFFFFF",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 44,
                      height: 44,
                      display: "grid",
                      placeItems: "center",
                      borderRadius: 13,
                      background: "#EAF7FF",
                      color: "#176A94",
                      fontSize: 21,
                    }}
                  >
                    ♡
                  </span>
                  <span>
                    <strong style={{ display: "block", color: c.cocoa, fontSize: 16 }}>
                      My NectarFusions
                    </strong>
                    <span style={{ display: "block", marginTop: 4, color: c.tan, fontSize: 12.5, lineHeight: 1.5 }}>
                      Personal orders, reorders, Honey Club, favorites, and delivery details.
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    pushPartnerLoginUrl();
                    setView("partnerPortal");
                  }}
                  style={{
                    width: "100%",
                    padding: "17px 18px",
                    textAlign: "left",
                    display: "grid",
                    gridTemplateColumns: "44px minmax(0,1fr)",
                    gap: 13,
                    alignItems: "center",
                    background: "#FFFFFF",
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 44,
                      height: 44,
                      display: "grid",
                      placeItems: "center",
                      borderRadius: 13,
                      background: "#FFF3C4",
                      color: "#7B5821",
                      fontSize: 20,
                      fontWeight: 900,
                    }}
                  >
                    B
                  </span>
                  <span>
                    <strong style={{ display: "block", color: c.cocoa, fontSize: 16 }}>
                      Partner Portal
                    </strong>
                    <span style={{ display: "block", marginTop: 4, color: c.tan, fontSize: 12.5, lineHeight: 1.5 }}>
                      Retail, foodservice, business gifting, and Hive Partner accounts.
                    </span>
                  </span>
                </button>
              </div>

              <button
                type="button"
                className="btn ghost"
                onClick={() => setAccountMenuOpen(false)}
                style={{ width: "100%", marginTop: 14, padding: 10 }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {!big && (eyebrow || title) && (
          <section className="nf-page-heading">
            <div className="nf-wrap">
              {eyebrow && <div className="nf-modern-kicker">{eyebrow}</div>}
              <h1 className="nf-page-title">
                {title || <>NECTAR<span>FUSIONS</span></>}
              </h1>
            </div>
          </section>
        )}

        {big && (
          <section className="nf-modern-hero">
            <div className="nf-wrap nf-modern-hero-grid">
              <div className="nf-modern-hero-copy">
                <img
                  className="nf-mobile-hero-logo"
                  src="/logo.png"
                  alt=""
                  aria-hidden="true"
                />
                <div className="nf-modern-kicker">Coleman, Michigan</div>
                <h1 className="nf-modern-title nf-layered-hero-title">
                  <span className="nf-hero-topline">Raw Michigan</span>
                  <span className="nf-hero-honey-word" aria-hidden="true">Honey</span>
                  <span className="nf-hero-bottomline">Infused. Shared.<br />Unforgettable.</span>
                </h1>
                <p className="nf-modern-subtitle">
                  <strong>
                    Handcrafted in small batches
                    <br />
                    with real and organic ingredients
                  </strong>
                  <span>No artificial flavors or syrups.</span>
                </p>
                <div className="nf-hero-actions">
                  <button
                    className="nf-modern-primary"
                    onClick={() => document.getElementById("order-section")?.scrollIntoView({ behavior: "smooth" })}
                  >
                    Start Your Order
                  </button>

                  <button
                    type="button"
                    className="nf-modern-secondary nf-difference-cta"
                    onClick={() => setView("about")}
                  >
                    The NectarFusions Difference
                  </button>
                </div>

                <div className="nf-modern-trust">
                  <div className="nf-modern-trust-item">
                    <div className="nf-modern-trust-icon-image" aria-hidden="true">
                      <img src="/trust-raw-unfiltered.png" alt="" />
                    </div>
                    <div>
                      <div className="nf-modern-trust-title">Raw &amp; Unfiltered</div>
                      <div className="nf-modern-trust-copy">Pollens &amp; Enzymes Intact.</div>
                    </div>
                  </div>

                  <div className="nf-modern-trust-item">
                    <div className="nf-modern-trust-icon-image" aria-hidden="true">
                      <img src="/trust-made-in-michigan.png" alt="" />
                    </div>
                    <div>
                      <div className="nf-modern-trust-title">Local &amp; Made in MI</div>
                      <div className="nf-modern-trust-copy">Coleman, Michigan</div>
                    </div>
                  </div>

                  <div className="nf-modern-trust-item">
                    <div className="nf-modern-trust-icon-image" aria-hidden="true">
                      <img src="/trust-real-ingredients.png" alt="" />
                    </div>
                    <div>
                      <div className="nf-modern-trust-title">Real Ingredients</div>
                      <div className="nf-modern-trust-copy">No artificial. Ever.</div>
                    </div>
                  </div>
                </div>
              </div>

              <img
                className="nf-modern-hero-image"
                src={cat?.homepageHeroImage || HERO_IMAGE}
                alt="NectarFusions raw Michigan honey jars"
              />
            </div>
          </section>
        )}

        {view !== "admin" && view !== "login" && view !== "partnerPortal" && !receipt && !checkoutOpen && !reviewOpen && (
          <nav
            className={`nf-universal-dock ${dockHasEntered ? "settled" : "entering"} ${view === "shop" ? "home-dock" : ""}`}
            aria-label="NectarFusions website navigation"
          >
            <div
              className="nf-universal-dock-inner"
              style={{ display: "flex", alignItems: "center", gap: 9 }}
            >
              <div className="nf-site-search open" style={{ flex: 1, minWidth: 0 }}>
                <div className="nf-site-search-row">
                  <input
                    id="nf-site-search-input"
                    ref={siteSearchRef}
                    type="search"
                    defaultValue=""
                    aria-label="Search NectarFusions"
                    placeholder="Search NectarFusions or enter an order number..."
                    onInput={() => { if (siteSearchHelp) setSiteSearchHelp(""); }}
                    onKeyDown={(event) => { if (event.key === "Enter") runSiteSearch(); }}
                  />
                  <button type="button" className="nf-site-search-submit" onClick={runSiteSearch}>
                    Search
                  </button>
                </div>
                {siteSearchHelp && (
                  <div className="nf-site-search-help" role="status">{siteSearchHelp}</div>
                )}
              </div>

              <a
                className="nf-text-us-fab"
                href={`sms:${CONTACT.phone.replace(/\D/g, "")}`}
                aria-label={`Text NectarFusions at ${CONTACT.phone}`}
                title="Text us"
              >
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M5 5.5h14v10H9l-4 3v-13Z" />
                  <path d="M8 9h8M8 12h5" />
                </svg>
                <span>Text us</span>
              </a>
            </div>
          </nav>
        )}

      </>
    );
  };

  const reorderFromMyNectarFusions = (order, account) => {
    const nextCart = [];
    let skipped = 0;

    const previousItems = order?.items || [];
    const pairItems = previousItems.filter((line) => line.size_label?.endsWith(" · Raw + Cranberry Bundle"));
    const requestedPairs = Math.min(...["original", "wild cranberry"].map(name => pairItems
      .filter(line => line.flavor_name?.trim().toLowerCase() === name)
      .reduce((n, line) => n + Number(line.qty), 0)));
    for (const item of previousItems.filter(line => !pairItems.includes(line))) {
      const flavor = cat?.flavors?.find(
        (row) => String(row.id) === String(item.flavor_id) || row.name === item.flavor_name
      );
      const size = cat?.sizes?.find((row) => String(row.id) === String(item.size_id));
      const typeId = String(item.type || "regular");
      if (!flavor || flavor.active === false || !size || !flavorAvailableForType(flavor, size.id, typeId)) {
        skipped += Number(item.qty || 0);
        continue;
      }

      const limit = inventoryLimit(flavor.id, size.id, typeId);
      const requestedQty = Math.max(1, Number(item.qty || 1));
      const qty = limit === null ? requestedQty : Math.min(requestedQty, Math.max(0, limit));
      if (qty < 1) {
        skipped += requestedQty;
        continue;
      }

      if (qty < requestedQty) skipped += requestedQty - qty;
      nextCart.push({
        flavor_id: flavor.id,
        flavor: flavor.name,
        hex: flavor.hex,
        size_id: size.id,
        type: typeId,
        ...(size.id === "gift-bear-6oz" && item.size_label?.endsWith(" with Gift Box") ? { boxed: true, giftWrap: true, giftTag: "" } : {}),
        qty,
      });
    }

    if (requestedPairs > 0) {
      const withPairs = changeBearPair(nextCart, requestedPairs);
      if (withPairs === nextCart) skipped += 2 * requestedPairs;
      else nextCart.splice(0, nextCart.length, ...withPairs);
    }
    if (!nextCart.length) {
      setErr("Those items are not currently available to reorder. Open the shop to choose today’s available flavors and sizes.");
      return { ok: false };
    }

    setCart(nextCart);
    setCust((current) => ({
      ...current,
      name: account?.name || current.name,
      phone: account?.phone || current.phone,
      email: account?.email || current.email,
      address: account?.address_line1 || current.address,
      city: account?.city || current.city,
    }));
    if (account?.zip) setZip(account.zip);
    setErr(skipped ? `${skipped} jar${skipped === 1 ? " was" : "s were"} unavailable and not added. The rest of the order is in your cart at today’s availability and pricing.` : null);
    pushHome();
    setView("shop");
    window.setTimeout(() => setCartOpen(true), 80);
    return { ok: true, skipped };
  };

  const applyMyNectarFusionsProfileToCheckout = (account) => {
    if (!account) return;
    setCust((current) => ({
      ...current,
      name: account.name || current.name,
      phone: account.phone || current.phone,
      email: account.email || current.email,
      address: account.address_line1 || current.address,
      city: account.city || current.city,
    }));
    if (account.zip) {
      setZip(account.zip);
      setSubZip(account.zip);
    }
  };

  const shopFlavorFromMyNectarFusions = (flavorId, account) => {
    applyMyNectarFusionsProfileToCheckout(account);
    const flavor = cat?.flavors?.find((item) => String(item.id) === String(flavorId));
    if (flavor) {
      const choice = shopSizes
        .flatMap((size) => [
          { sizeId: size.id, typeId: "regular" },
          ...(spunEnabled ? [{ sizeId: size.id, typeId: "spun" }] : []),
        ])
        .find((item) => {
          if (!flavorAvailableForType(flavor, item.sizeId, item.typeId)) return false;
          const limit = inventoryLimit(flavor.id, item.sizeId, item.typeId);
          return limit === null || limit > 0;
        });
      if (choice) {
        setPickSize(choice.sizeId);
        setPickType(choice.typeId);
      }
    }
    pushHome();
    setView("shop");
    setTopPickFocusId(String(flavorId));
    window.setTimeout(() => {
      document.getElementById(`flavor-card-${flavorId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 180);
  };

  const handlePublicLink = (event, nextView) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    event.preventDefault();
    setView(nextView);
  };

  const nav = (
    <>
      <a className="btn ghost nf-gifts-nav-link" href="/gifts" onClick={(event) => handlePublicLink(event, "gifts")}>Gifts</a>
      <a className="btn ghost" href="/bulk-honey" onClick={(event) => handlePublicLink(event, "bulkHoney")}>Bulk &amp; Rewards</a>
      <a className="btn ghost" href="/about" onClick={(event) => handlePublicLink(event, "about")}>About</a>
      <a className="btn ghost" href="/stories">Stories</a>
      <a className="btn ghost" href="/find-us" onClick={(event) => handlePublicLink(event, "find")}>Find Us</a>
      <a className="btn ghost" href="/honey-club" onClick={(event) => handlePublicLink(event, "subscribe")}>Honey Club</a>
      <button className="btn ghost" onClick={() => { pushMyNectarFusionsUrl(); setView("myNectarFusions"); }}>My NectarFusions</button>
      <a className="btn ghost" href="/order-help" onClick={(event) => handlePublicLink(event, "help")}>Help | FAQ</a>
      <a className="btn ghost" href="/reviews" onClick={(event) => handlePublicLink(event, "reviews")}>Reviews</a>
      <a className="btn ghost" href="/partner" onClick={(event) => handlePublicLink(event, "partner")}>Partner</a>
      <a className="btn ghost" href="/policies" onClick={(event) => handlePublicLink(event, "policy")}>Policies</a>
    </>
  );

  /* ================= PRIVATE HONEY CLUB ACCOUNT ================= */
  const clubToken = clubTokenFromUrl();

  if (clubToken) {
    return (
      <HoneyClubAccount
        Header={Header}
        token={clubToken}
        onBack={() => {
          pushHome();
          setErr(null);
          setView("shop");
        }}
      />
    );
  }

  /* ================= MY NECTARFUSIONS ================= */
  if (view === "myNectarFusions" || myNectarFusionsFromUrl()) {
    return (
      <div className="nf">
        <style>{CSS}</style>
        <MyNectarFusionsPage
          Header={Header}
          catalog={cat}
          onBack={(account) => { applyMyNectarFusionsProfileToCheckout(account); pushHome(); setView("shop"); }}
          onReorder={reorderFromMyNectarFusions}
          onShopFlavor={shopFlavorFromMyNectarFusions}
          onJoinClub={(account) => { applyMyNectarFusionsProfileToCheckout(account); pushHome(); setView("subscribe"); }}
          onOpenOrder={async (token) => {
            pushOrderUrl(token);
            const found = await api.getOrderWithRetry(token);
            setReceipt({ ...found, token });
            setErr(null);
            setView("shop");
          }}
        />
      </div>
    );
  }

  if (view === "whiteLabel" || window.location.pathname === "/white-label" || (partnerLoginFromUrl() && new URLSearchParams(window.location.search).get("intent")==="white-label")) {
    return <div className="nf"><style>{CSS}</style><Header eyebrow="Personalized business gifts" title="WHITE LABELS" right={<a href="/" className="btn ghost">Back to shop</a>}/><main style={{maxWidth:1000,margin:"24px auto",padding:"0 16px 120px"}}><WhiteLabelOrdering guest /></main></div>;
  }
  /* ================= PARTNER PORTAL ================= */
  if (view === "partnerPortal" || partnerLoginFromUrl()) {
    return (
      <PartnerPortalPage
        Header={Header}
        styles={CSS}
        onBack={() => {
          pushHome();
          setView("partner");
        }}
      />
    );
  }

  /* ================= BULK HONEY + JAR REWARDS ================= */
  if (view === "bulkHoney") {
    return <BulkHoneyPage
      Header={Header} styles={CSS} catalog={cat} cart={cart}
      onShop={() => setView("shop")} onAddBulk={addBulkToCart}
    />;
  }

  /* ================= GIFTS ================= */
  if (view === "gifts" || view === "holidayGifts" || view === "businessGifts") {
    return (
      <GiftsPage
        mode={view === "holidayGifts" ? "holiday" : view === "businessGifts" ? "business" : "overview"}
        Header={Header}
        styles={CSS}
        onShop={() => setView("shop")}
        onAddGift={addGiftToCart}
        giftInventory={giftInventory}
        onEvents={() => setView("eventGateway")}
        onBusinessApply={() => {
          try { window.sessionStorage.setItem("nf-gifts-business-referral", "1"); }
          catch { /* Business page is still accessible without session storage. */ }
          setView("partner");
        }}
      />
    );
  }

  /* ================= PARTNER ================= */
  if (view === "partner") {
    return <PartnerPage
      Header={Header}
      styles={CSS}
      onBack={() => setView("shop")}
      onPartnerLogin={() => {
        pushPartnerLoginUrl();
        setView("partnerPortal");
      }}
      submitProgramApplication={api.submitPartnerProgramApplication}
    />;
  }

  /* ================= FIND NECTARFUSIONS ================= */
  if (view === "find") {
    return <FindNectarFusions Header={Header} onBack={() => setView("shop")} marketDates={cat.marketDates ?? []} />;
  }

  /* ================= REVIEWS ================= */
  if (view === "reviews") {
    return <ReviewsPage
      Header={Header}
      styles={CSS}
      flavors={cat.flavors ?? []}
      onBack={() => setView("shop")}
      onShopFlavor={(flavorId) => {
        const flavor = cat.flavors.find((item) => item.id === flavorId);
        if (flavor) {
          const choice = shopSizes
            .flatMap((size) => [
              { sizeId: size.id, typeId: "regular" },
              ...(spunEnabled ? [{ sizeId: size.id, typeId: "spun" }] : []),
            ])
            .find((item) => {
              if (!flavorAvailableForType(flavor, item.sizeId, item.typeId)) return false;
              const limit = inventoryLimit(flavor.id, item.sizeId, item.typeId);
              return limit === null || limit > 0;
            });
          if (choice) {
            setPickSize(choice.sizeId);
            setPickType(choice.typeId);
          }
        }
        setView("shop");
        setTopPickFocusId(flavorId);
        window.setTimeout(() => {
          document.getElementById(`flavor-card-${flavorId}`)?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
        }, 180);
      }}
    />;
  }


  /* ================= SPECIAL EVENT AUDIENCE GATEWAY ================= */
  if (view === "eventGateway") {
    const chooseBusinessEventPath = () => {
      try {
        window.sessionStorage.setItem(
          "nf-special-event-business-referral",
          "1"
        );
      } catch {
        // Continue even if session storage is unavailable.
      }

      setView("partner");
    };

    return (
      <div className="nf">
        <style>{CSS}</style>
        <Header
          eyebrow="Special Event Honey"
          title="WHO ARE YOU ORDERING FOR?"
          right={
            <button
              className="btn ghost"
              onClick={() => setView("shop")}
            >
              Back to shop
            </button>
          }
        />

        <main
          className="nf-wrap"
          style={{
            maxWidth: 940,
            paddingTop: 34,
            paddingBottom: 100,
          }}
        >
          <section
            style={{
              padding: "clamp(24px,5vw,42px)",
              border: "1px solid #E6D6B8",
              borderRadius: 26,
              background:
                "linear-gradient(145deg,#FFFDF8,#FFF4CC)",
              boxShadow: "0 18px 44px rgba(74,51,19,.09)",
            }}
          >
            <div
              className="nf-modern-kicker"
              style={{ color: "#A96500" }}
            >
              We&apos;ll send you to the right ordering experience
            </div>

            <div
              className="display"
              style={{
                marginTop: 7,
                color: "#4A3313",
                fontSize: "clamp(38px,6vw,62px)",
                lineHeight: .95,
              }}
            >
              INDIVIDUAL OR BUSINESS?
            </div>

            <p
              style={{
                maxWidth: 700,
                margin: "11px 0 0",
                color: "#5F6F78",
                fontSize: 15,
                lineHeight: 1.7,
                fontWeight: 650,
              }}
            >
              Personal celebrations and business events use
              different ordering options so we can show you the
              quantities, offers, and customization that fit your
              event.
            </p>

            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit,minmax(260px,1fr))",
                gap: 16,
                marginTop: 24,
              }}
            >
              <a
                href="/special-events/order"
                className="btn"
                onClick={(event) =>
                  handlePublicLink(event, "events")
                }
                style={{
                  minHeight: 245,
                  padding: 24,
                  borderRadius: 20,
                  textAlign: "left",
                  display: "block",
                  background: "#FFFFFF",
                  textDecoration: "none",
                }}
              >
                <span
                  style={{
                    display: "block",
                    fontSize: 12,
                    fontWeight: 900,
                    letterSpacing: ".08em",
                    textTransform: "uppercase",
                    color: "#A96500",
                  }}
                >
                  Personal event
                </span>

                <span
                  className="display"
                  style={{
                    display: "block",
                    marginTop: 8,
                    fontSize: 38,
                    color: "#4A3313",
                  }}
                >
                  INDIVIDUAL
                </span>

                <span
                  style={{
                    display: "block",
                    marginTop: 10,
                    fontSize: 14,
                    lineHeight: 1.65,
                    fontWeight: 700,
                    color: "#5F6F78",
                  }}
                >
                  Weddings, showers, parties, celebrations,
                  personal gifts, and community events. Shop 25,
                  50, or 100-favor bundles or build an exact
                  custom order.
                </span>

                <span
                  style={{
                    display: "block",
                    marginTop: 18,
                    fontWeight: 900,
                    color: "#A96500",
                  }}
                >
                  Continue to Special Event Honey →
                </span>
              </a>

              <button
                type="button"
                className="btn"
                onClick={chooseBusinessEventPath}
                style={{
                  minHeight: 245,
                  padding: 24,
                  borderRadius: 20,
                  textAlign: "left",
                  display: "block",
                  background:
                    "linear-gradient(145deg,#153B51,#1D6584)",
                  borderColor: "#153B51",
                  color: "#FFFFFF",
                }}
              >
                <span
                  style={{
                    display: "block",
                    fontSize: 12,
                    fontWeight: 900,
                    letterSpacing: ".08em",
                    textTransform: "uppercase",
                    color: "#F7C41C",
                  }}
                >
                  Company or organization
                </span>

                <span
                  className="display"
                  style={{
                    display: "block",
                    marginTop: 8,
                    fontSize: 38,
                    color: "#FFFFFF",
                  }}
                >
                  BUSINESS
                </span>

                <span
                  style={{
                    display: "block",
                    marginTop: 10,
                    fontSize: 14,
                    lineHeight: 1.65,
                    fontWeight: 700,
                    color: "#E1EDF2",
                  }}
                >
                  Businesses are reviewed for partner-only
                  special offers, volume event options, and
                  business gifting. Apply through the NectarFusions
                  Partner Portal to access approved offers.
                </span>

                <span
                  style={{
                    display: "block",
                    marginTop: 18,
                    fontWeight: 900,
                    color: "#F7C41C",
                  }}
                >
                  Continue to Partner Signup →
                </span>
              </button>
            </div>
          </section>
        </main>
      </div>
    );
  }

  /* ================= SPECIAL EVENTS ================= */
  if (view === "events") {
    const allFlavors = (cat?.flavors || []).filter(
      (flavor) => flavor.active !== false
    );

    const topPickIds = (cat?.topPicks || [])
      .filter(
        (pick) =>
          pick.active !== false &&
          pick.flavor_id
      )
      .map((pick) => String(pick.flavor_id));

    const coreIds = allFlavors
      .filter(
        (flavor) =>
          cat?.flavorCategories?.[String(flavor.id)] === "core"
      )
      .map((flavor) => String(flavor.id));

    const fallbackIds = allFlavors.map(
      (flavor) => String(flavor.id)
    );

    const topSixIds = [
      ...new Set([
        ...topPickIds,
        ...coreIds,
        ...fallbackIds,
      ]),
    ].slice(0, 6);

    const flavorOptions = topSixIds
      .map((id) =>
        allFlavors.find(
          (flavor) => String(flavor.id) === id
        )
      )
      .filter(Boolean)
      .map((flavor) => ({
        id: String(flavor.id),
        name: flavor.name,
      }));

    return (
      <SpecialEventRequest
        Header={Header}
        onBack={() => setView("shop")}
        flavorOptions={flavorOptions}
        deliveryZones={cat?.zones || []}
      />
    );
  }

  /* ================= ORDER HELP ================= */
  if (view === "help") {
    return <OrderHelp Header={Header} onBack={() => setView("shop")}
      initialOrderNo={searchedOrderNo}
      onOrderFound={async (orderNo, email) => {
        const token = await api.findOrder(orderNo, email);
        pushOrderUrl(token);
        const found = await api.getOrderWithRetry(token);
        setReceipt({ ...found, token });
        setErr(null);
        setView("shop");
      }} />;
  }

  /* ================= LOGIN ================= */
  if (view === "login") return <Login onDone={() => setView("admin")} onBack={() => setView("shop")} Header={Header} />;

  /* ================= ADMIN ================= */
  if (view === "admin") {
    if (!isAdmin) return <Login onDone={() => setView("admin")} onBack={() => setView("shop")} Header={Header} />;
    return <Admin cat={cat} reload={reload} Header={Header}
      onExit={() => setView("shop")} onSignOut={async () => { await api.signOut(); setView("shop"); }} />;
  }

  /* ================= RECEIPT ================= */
  if (receipt) {
    const sponsorOnlyReceipt = receipt.items?.length > 0 && receipt.items.every(it => !it.flavor_id);
    const cancelled = receipt.status === "cancelled";
    const paymentPending =
      !cancelled && receipt.requires_prepay && !receipt.paid;
    const left = receipt.change_minutes_left ?? receipt.minutes_left ?? 0;
    const canChange = !cancelled && receipt.can_change !== false && left > 0;
    if (receipt.method === "market") {
      return (
        <MarketConfirmationPage
          receipt={receipt}
          cancelled={cancelled}
          canChange={canChange}
          minutesLeft={left}
          busy={busy}
          error={err}
          onReplace={replaceFlavor}
          onPay={pay}
          onStartAnother={() => {
            pushHome();
            setReceipt(null);
            setErr(null);
            setCust({ name: "", phone: "", email: "", address: "", notes: "" });
            setView("shop");
          }}
          onHome={() => {
            pushHome();
            setReceipt(null);
            setErr(null);
            setView("shop");
          }}
          onStory={() => {
            pushHome();
            setReceipt(null);
            setErr(null);
            setView("about");
          }}
          onJoinClub={() => {
            pushHome();
            setReceipt(null);
            setErr(null);
            setView("subscribe");
          }}
          contactEmail={CONTACT.email}
          contactPhone={CONTACT.phone}
          Logo={Logo}
          styles={CSS}
        />
      );
    }

    return (
      <div className="nf"><style>{CSS}</style>
        <div className="head">
          <div className="nf-wrap" style={{ paddingTop: 26, paddingBottom: 28, textAlign: "center" }}>
            <div style={{ display: "flex", justifyContent: "center" }}><Logo size={68} /></div>
            <div className="eyebrow" style={{ color: cancelled ? c.tan : c.amber, marginTop: 10 }}>
              {cancelled
                ? "Cancelled"
                : paymentPending
                  ? "Payment required"
                  : "Order confirmed"}
            </div>
            <div className="num" style={{ fontSize: 74, marginTop: 2, color: cancelled ? c.tan : c.black,
              textDecoration: cancelled ? "line-through" : "none" }}>#{receipt.order_no}</div>
            {paymentPending && (
              <p style={{ color: c.brown, fontSize: 14.5, margin: "4px auto 0", maxWidth: 360, lineHeight: 1.55 }}>
                Your order is saved, but it is not confirmed until Square payment is complete.
              </p>
            )}
            {!cancelled && receipt.method === "market" && (
              <p style={{ color: c.brown, fontSize: 14.5, margin: "4px auto 0", maxWidth: 320, lineHeight: 1.55 }}>
                Show this number at the table and we&rsquo;ll have your jars ready.
              </p>
            )}
          </div>
        </div>

        <div className="nf-wrap" style={{ paddingTop: 24 }}>
          {err && <div className="err" style={{ marginBottom: 16 }}>{err}</div>}

          {cancelled ? (
            <div className="card" style={{ padding: 20, textAlign: "center", fontSize: 15, lineHeight: 1.6 }}>
              Order #{receipt.order_no} is cancelled. Nothing is owed.
            </div>
          ) : (
            <>
              <div className="card" style={{ padding: 18 }}>
                <div className="eyebrow" style={{ marginBottom: 10 }}>
                  {sponsorOnlyReceipt ? "Hive Sponsorship · No shipping" : receipt.method === "market" ? "Pickup" : receipt.method === "ship" ? "Shipping" : "Delivery"}
                </div>
                {receipt.items?.map((it, i) => (
                  <div key={i} style={{ fontSize: 14.5, padding: "3px 0" }}>
                    {it.flavor_id ? <>{it.qty}× {it.size} {typeName(it.type)} — {it.flavor}</> : <>{it.qty}× Annual Hive Sponsorship — {it.flavor}</>}
                  </div>
                ))}
                <div style={{ borderTop: "1px solid #E2D6C4", marginTop: 14, paddingTop: 13,
                  display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <span style={{ fontWeight: 600 }}>Total</span>
                  <span className="num" style={{ fontSize: 30, color: c.darkBrown }}>{money(receipt.total_cents / 100)}</span>
                </div>
              </div>

              {receipt.requires_prepay && !receipt.paid && (
                <div className="card" style={{ padding: 17, marginTop: 16, borderColor: c.amber, background: "#FFFBF0" }}>
                  <div className="eyebrow" style={{ marginBottom: 6 }}>Payment</div>
                  <p style={{ fontSize: 14, lineHeight: 1.6, margin: "0 0 12px" }}>
                    {receipt.method === "market"
                      ? <>This order needs to be paid before we pack it. Once it&rsquo;s paid, your jars are set aside and waiting at the table.</>
                      : sponsorOnlyReceipt ? <>Pay securely to confirm your annual Hive Sponsorship. No shipment is required.</> : <>Pay now and we&rsquo;ll start packing. Nothing leaves our hands until it&rsquo;s paid.</>}
                  </p>
                  <button className="btn solid" style={{ width: "100%", padding: 14, fontSize: 15 }}
                    disabled={busy} onClick={pay}>
                    {busy ? "Opening Square…" : `Pay ${money(receipt.total_cents / 100)} securely`}
                  </button>
                  <div style={{ fontSize: 11.5, color: c.brown, marginTop: 8, textAlign: "center" }}>
                    Card handled by Square. We never see your card number.
                  </div>
                </div>
              )}

              {receipt.paid && (
                <div className="card" style={{ padding: 15, marginTop: 16, borderColor: "#8FA97B",
                  background: "#FCFDFA", textAlign: "center" }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#4F6B3C" }}>✓ Paid</div>
                  <div style={{ fontSize: 13, color: c.brown, marginTop: 3 }}>
                    {sponsorOnlyReceipt ? "Thank you for supporting the bees. No shipping is required." : "Thank you. We’re packing your jars."}
                  </div>
                </div>
              )}

              {!receipt.requires_prepay && !receipt.paid && (
                <p style={{ color: c.brown, fontSize: 14, marginTop: 16, lineHeight: 1.6, textAlign: "center" }}>
                  Pay at the market table — cash, card, or tap.
                </p>
              )}

              <p style={{ color: c.tan, fontSize: 13, marginTop: 14, lineHeight: 1.6, textAlign: "center" }}>
                {paymentPending ? "Payment instructions are" : "A confirmation is"} on the way to{" "}
                <strong style={{ color: c.brown }}>{receipt.email}</strong>.
              </p>

              <div className="card" style={{ padding: 17, marginTop: 20, background: "#FFFBF0", borderColor: c.gold }}>
                <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 8 }}>
                  <Logo size={30} />
                  <div className="display" style={{ fontSize: 23 }}>JOIN THE HONEY CLUB</div>
                </div>
                <p style={{ fontSize: 14, lineHeight: 1.6, margin: "0 0 12px" }}>
                  {receipt.fee_cents > 0
                    ? <>You just paid <strong>{money(receipt.fee_cents / 100)}</strong> for delivery. Members never do — no fee, no minimum. Same shelf price on the honey, plus a bonus jar every third box.</>
                    : <>Same shelf price on the honey, free delivery with no minimum, and a bonus jar every third box.</>}
                </p>
                <button className="btn solid" style={{ width: "100%", padding: 13 }}
                  onClick={() => { pushHome(); setReceipt(null); setView("subscribe"); }}>View Offers</button>
              </div>

              {canChange ? (
                <div style={{ marginTop: 22, textAlign: "center" }}>
                  <button className="btn danger" style={{ padding: "12px 24px" }} onClick={kill} disabled={busy}>
                    {busy ? "Cancelling…" : "Cancel this order"}
                  </button>
                  <div style={{ fontSize: 12.5, color: c.tan, marginTop: 8 }}>
                    You can cancel for another <strong style={{ color: c.brown }}>{left} min</strong>.
                  </div>
                </div>
              ) : (
                <div className="card" style={{ padding: 14, marginTop: 22, textAlign: "center", background: "#FBF7F1",
                  fontSize: 13.5, color: c.brown, lineHeight: 1.55 }}>
                  {sponsorOnlyReceipt ? "The order cancellation window has closed. Need assistance? Call or text." : "The cancellation window has closed — your jars are being packed. Need a change? Call or text."}
                </div>
              )}
            </>
          )}

          <div className="card" style={{ padding: 14, marginTop: 26, background: "#FBF7F1", fontSize: 12.5,
            color: c.brown, lineHeight: 1.6, textAlign: "center" }}>
            Keep this page — <strong style={{ color: c.darkBrown }}>bookmark it or find it in your email</strong> — and you
            can pull your order back up any time.
          </div>
          <button className="btn ghost" style={{ width: "100%", padding: 14, marginTop: 10 }}
            onClick={() => { pushHome(); setReceipt(null); setErr(null); setCust({ name:"", phone:"", email:"", address:"", notes:"" }); }}>
            Start another order
          </button>
        </div>
      </div>
    );
  }

  /* ================= SUBSCRIBE ================= */
  if (view === "subscribe") {
    if (subDone) {
      return (
        <div className="nf"><style>{CSS}</style>
          <div className="head">
            <div className="nf-wrap" style={{ paddingTop: 26, paddingBottom: 28, textAlign: "center" }}>
              <div style={{ display: "flex", justifyContent: "center" }}><Logo size={68} /></div>
              <div className="eyebrow" style={{ color: c.amber, marginTop: 10 }}>Welcome to the club</div>
              <div className="num" style={{ fontSize: 66, marginTop: 2 }}>#{subDone.subNo}</div>
            </div>
          </div>
          <div className="nf-wrap" style={{ paddingTop: 24 }}>
            <div className="card" style={{ padding: 18, textAlign: "center" }}>
              <div style={{ fontSize: 17, fontWeight: 700 }}>{subDone.planName}</div>
              <div className="num" style={{ fontSize: 30, color: c.darkBrown, marginTop: 6 }}>{money(subDone.price)} per box</div>
            </div>
            <p style={{ fontSize: 14, color: c.brown, marginTop: 18, lineHeight: 1.6, textAlign: "center" }}>
              We&rsquo;ll email you a secure Square link to put a card on file. Nothing is charged until you do.
            </p>
            <button className="btn ghost" style={{ width: "100%", padding: 14, marginTop: 22 }}
              onClick={() => {
                setSubDone(null);
                setPlan(null);
                setSubMethod(null);
                setSubZip("");
                setFlavorMode("surprise");
                setFlavorPreferences([]);
                setFlavorRequests("");
                setSubMarketDateId("");
                setSubMarketPopupStep(0);
                setView("shop");
              }}>
              Back to the shop
            </button>
          </div>
        </div>
      );
    }

    const p = cat.plans.find((x) => x.id === plan);
    const planShipOK = p && p.price >= cat.shipFreeOver;
    const subOK = p && subMethod &&
      (subMethod !== "delivery" || subZone) &&
      (subMethod !== "market" || subMarketDateId) &&
      cust.name.trim() && cust.phone.trim() && cust.email.trim() &&
      (subMethod === "market" || cust.address.trim()) && !busy;

    const join = async () => {
      setBusy(true); setErr(null);
      try {
        const r = await api.startSubscription({
          planId: p.id, cadence, method: subMethod,
          name: cust.name, phone: cust.phone, email: cust.email,
          address: cust.address || null, zip: subMethod === "delivery" ? subZip : null,
          marketDateId: subMethod === "market" ? subMarketDateId : null,
          flavorMode,
          flavorPreferences,
          flavorRequests: flavorRequests.trim() || null,
        });
        // Straight to Square to put a card on file. Nothing is charged
        // until they do, and the subscription stays "pending" until
        // Square's webhook tells us the card is real.
        const url = await api.subscribeLink(r.token);
        window.location.href = url;
      } catch (e) { setErr(e.message); }
      setBusy(false);
    };

    return (
      <div className="nf"><style>{CSS}</style>
        {subMarketPopupStep > 0 && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Market pickup availability"
            onClick={() => setSubMarketPopupStep(0)}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 420,
              display: "grid",
              placeItems: "center",
              padding: 16,
              background: "rgba(27,16,5,.58)",
            }}
          >
            <div
              className="card"
              onClick={(event) => event.stopPropagation()}
              style={{
                width: "min(520px,100%)",
                padding: 24,
                borderColor: c.gold,
                boxShadow: "0 24px 60px rgba(0,0,0,.24)",
              }}
            >
              {subMarketPopupStep === 1 ? (
                <>
                  <div className="eyebrow">Market Pickup</div>
                  <div className="display" style={{ fontSize: 31, marginTop: 6 }}>
                    NO MARKETS ARE AVAILABLE RIGHT NOW
                  </div>
                  <p style={{ color: c.brown, lineHeight: 1.65, margin: "10px 0 16px" }}>
                    There are no active upcoming market dates on the NectarFusions calendar.
                  </p>
                  <button
                    type="button"
                    className="btn solid"
                    style={{ width: "100%", padding: 13 }}
                    onClick={() => setSubMarketPopupStep(2)}
                  >
                    Show Me My Other Options
                  </button>
                  <button
                    type="button"
                    className="btn ghost"
                    style={{ width: "100%", padding: 11, marginTop: 8 }}
                    onClick={() => setSubMarketPopupStep(0)}
                  >
                    Close
                  </button>
                </>
              ) : (
                <>
                  <div className="eyebrow">Available alternatives</div>
                  <div className="display" style={{ fontSize: 31, marginTop: 6 }}>
                    HOW WOULD YOU LIKE YOUR HONEY?
                  </div>
                  <div style={{ display: "grid", gap: 9, marginTop: 16 }}>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: 14, textAlign: "left" }}
                      onClick={() => {
                        setSubMethod("delivery");
                        setSubMarketDateId("");
                        setSubMarketPopupStep(0);
                      }}
                    >
                      <strong>Local Delivery</strong>
                      <span style={{ display: "block", marginTop: 3 }}>
                        Free for Honey Club members. Enter your ZIP to confirm your delivery area.
                      </span>
                    </button>
                    {planShipOK ? (
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: 14, textAlign: "left", borderColor: c.sky }}
                        onClick={() => {
                          setSubMethod("ship");
                          setSubMarketDateId("");
                          setSubMarketPopupStep(0);
                        }}
                      >
                        <strong>Free Shipping</strong>
                        <span style={{ display: "block", marginTop: 3 }}>
                          This box qualifies for free shipping in Michigan.
                        </span>
                      </button>
                    ) : (
                      <div
                        className="card"
                        style={{
                          padding: 13,
                          background: "#F6F8FA",
                          color: c.brown,
                          fontSize: 13,
                          lineHeight: 1.5,
                        }}
                      >
                        Shipping is not available for this box size under the current Honey Club shipping rules.
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn ghost"
                    style={{ width: "100%", padding: 11, marginTop: 10 }}
                    onClick={() => setSubMarketPopupStep(0)}
                  >
                    Close
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        <Header eyebrow="The Honey Club" title="SUBSCRIBE"
          right={<button className="btn ghost nf-back-to-shop" onClick={() => setView("shop")}>Back to shop</button>} />
        <div className="nf-wrap" style={{ paddingTop: 24 }}>
          {err && <div className="err" style={{ marginBottom: 16 }}>{err}</div>}

          <section className="nf-club-intro nf-club-intro-outlined nf-club-reveal">
            <div className="nf-modern-kicker">Built around your taste</div>
            <h2 className="nf-club-page-title">A Honey Club Made for Discovery</h2>
            <p>
              Tell us what you love, request specific flavors, or choose <strong>Surprise Me</strong> and let us
              build a box around your preferences. Every box is packed by hand in Coleman.
            </p>
          </section>

          <section className="nf-club-benefits nf-club-reveal" style={{ "--nf-club-delay": "90ms" }}>
            <div className="nf-club-benefits-heading">You pay shelf price. Here&rsquo;s what&rsquo;s free.</div>
            {[
              ["delivery", "Free local delivery", "No fee, no minimum — ever."],
              ["bonus", "A bonus jar every 3rd box", "Our pick. Free."],
              ["locked", "Your price is locked", "Whatever you join at, you keep."],
              ["first", "First pick", "Seasonal flavors go to members first."],
              ["skip", "Skip anytime", "One tap. No phone call."],
            ].map(([icon, title, description], index) => (
              <article key={title} className="nf-club-benefit"
                style={{ "--nf-benefit-delay": `${150 + index * 70}ms` }}>
                <ClubBenefitIcon kind={icon} />
                <div>
                  <strong>{title}</strong>
                  <p>{description}</p>
                </div>
              </article>
            ))}
          </section>

          <h2 className="nf-club-section-title nf-club-reveal" style={{ "--nf-club-delay": "170ms" }}>
            Choose Your Box
          </h2>
          {cat.plans.map((pl) => (
            <button key={pl.id} className={`btn ${plan === pl.id ? "on" : ""}`}
              onClick={() => { setPlan(pl.id); if (subMethod === "ship" && pl.price < cat.shipFreeOver) setSubMethod(null); }}
              style={{ width: "100%", padding: "14px 15px", marginBottom: 8, textAlign: "left",
                display: "flex", alignItems: "center", gap: 12, borderColor: pl.is_bulk && plan !== pl.id ? c.sky : undefined }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                  <span className="display" style={{ fontSize: 23 }}>{pl.name.toUpperCase()}</span>
                  {pl.is_bulk && <span className="tag" style={{ background: c.sky }}>Ships free</span>}
                </div>
                <div className="nf-club-plan-contents">{pl.contents}</div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div className="num" style={{ fontSize: 26 }}>{money(pl.price)}</div>
                <div style={{ fontSize: 10.5, color: c.tan, fontWeight: 600 }}>per box</div>
              </div>
            </button>
          ))}

          {p && (
            <>
              <div className="eyebrow" style={{ margin: "26px 0 10px" }}>How often?</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {CADENCES.map((cd) => (
                  <button key={cd.id} className={`btn ${cadence === cd.id ? "on" : ""}`} onClick={() => setCadence(cd.id)}
                    style={{ padding: 13, textAlign: "left" }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700 }}>{cd.label}</div>
                    <div style={{ fontSize: 11.5, opacity: .72, marginTop: 2 }}>{cd.note}</div>
                  </button>
                ))}
              </div>

              <section className="nf-club-preferences nf-club-reveal" style={{ "--nf-club-delay": "230ms" }}>
                <div className="nf-modern-kicker">Personalize every box</div>
                <h2 className="nf-club-section-title">How Should We Choose?</h2>

                <div className="nf-club-choice-grid">
                  <button type="button"
                    className={`nf-club-choice ${flavorMode === "surprise" ? "selected" : ""}`}
                    onClick={() => setFlavorMode("surprise")}>
                    <strong>Surprise Me</strong>
                    <span>We&rsquo;ll choose a thoughtful mix using your taste preferences.</span>
                  </button>
                  <button type="button"
                    className={`nf-club-choice ${flavorMode === "request" ? "selected" : ""}`}
                    onClick={() => setFlavorMode("request")}>
                    <strong>I Have Requests</strong>
                    <span>Tell us which flavors you&rsquo;d love to receive.</span>
                  </button>
                </div>

                <div className="nf-club-preference-label">What sounds good?</div>
                <div className="nf-club-preference-chips">
                  {[
                    "Sweet & Fruity",
                    "Warm & Cozy",
                    "Spicy & Bold",
                    "BBQ & Savory",
                    "Coffee & Cocoa",
                    "Classic Honey",
                  ].map((preference) => {
                    const selected = flavorPreferences.includes(preference);
                    return (
                      <button key={preference} type="button"
                        className={selected ? "selected" : ""}
                        onClick={() => setFlavorPreferences((current) =>
                          selected
                            ? current.filter((item) => item !== preference)
                            : [...current, preference]
                        )}>
                        {preference}
                      </button>
                    );
                  })}
                </div>

                <label className="nf-club-request-field">
                  <span>{flavorMode === "request" ? "Flavor requests" : "Anything we should know? (optional)"}</span>
                  <textarea rows={3}
                    value={flavorRequests}
                    placeholder={flavorMode === "request"
                      ? "Examples: Blueberry, Cinnamon, no spicy flavors..."
                      : "Allergies, favorites, flavors to avoid, or leave this blank for a full surprise."}
                    onChange={(event) => setFlavorRequests(event.target.value)}
                  />
                </label>
                <p className="nf-club-preference-note">
                  Requests guide each box and are subject to seasonal availability.
                </p>
              </section>

              <div className="eyebrow" style={{ margin: "26px 0 10px" }}>How do you want it?</div>
              <div style={{ display: "grid", gap: 8 }}>
                <button
                  className={`btn ${subMethod === "market" ? "on" : ""}`}
                  onClick={() => {
                    if (!(cat.marketDates?.length)) {
                      setSubMethod(null);
                      setSubMarketDateId("");
                      setSubMarketPopupStep(1);
                      return;
                    }
                    setSubMethod("market");
                    setSubZip("");
                    setSubMarketPopupStep(0);
                  }}
                  style={{ padding: 14, textAlign: "left" }}>
                  <div className="display" style={{ fontSize: 21 }}>MARKET PICKUP</div>
                  <div style={{ fontSize: 12, opacity: .72, marginTop: 2 }}>Grab it from our table. Free.</div>
                </button>
                <button
                  className={`btn ${subMethod === "delivery" ? "on" : ""}`}
                  onClick={() => {
                    setSubMethod("delivery");
                    setSubMarketDateId("");
                    setSubMarketPopupStep(0);
                  }}
                  style={{ padding: 14, textAlign: "left" }}>
                  <div className="display" style={{ fontSize: 21 }}>LOCAL DELIVERY</div>
                  <div style={{ fontSize: 12, opacity: .72, marginTop: 2 }}>
                    <strong style={{ color: c.amber }}>Free for members</strong> — no minimum.
                  </div>
                </button>
                {planShipOK && (
                  <button
                    className={`btn ${subMethod === "ship" ? "on" : ""}`}
                    onClick={() => {
                      setSubMethod("ship");
                      setSubMarketDateId("");
                      setSubMarketPopupStep(0);
                    }}
                    style={{ padding: 14, textAlign: "left", borderColor: subMethod === "ship" ? c.amber : c.sky }}>
                    <div className="display" style={{ fontSize: 21 }}>FREE SHIPPING</div>
                    <div style={{ fontSize: 12, opacity: .72, marginTop: 2 }}>Anywhere in Michigan</div>
                  </button>
                )}
              </div>

              {subMethod === "market" && (
                <div style={{ marginTop: 12 }}>
                  <div
                    className="card"
                    style={{
                      padding: 14,
                      borderColor: c.gold,
                      background: "#FFFBF0",
                    }}
                  >
                    <div className="eyebrow">Choose your pickup market</div>
                    <p style={{ margin: "6px 0 12px", color: c.brown, fontSize: 13.5, lineHeight: 1.55 }}>
                      Your selected market will be saved with your Honey Club membership.
                    </p>
                    <div style={{ display: "grid", gap: 7 }}>
                      {cat.marketDates.map((market) => (
                        <button
                          key={market.id}
                          type="button"
                          className={`btn ${subMarketDateId === market.id ? "on" : ""}`}
                          style={{
                            padding: "11px 12px",
                            textAlign: "left",
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 10,
                            alignItems: "center",
                          }}
                          onClick={() => setSubMarketDateId(market.id)}
                        >
                          <span>
                            <strong>{market.venue?.name || "NectarFusions Market"}</strong>
                            <span style={{ display: "block", marginTop: 3, fontSize: 12, opacity: .72 }}>
                              {market.venue?.where_at}
                              {market.venue?.hours ? ` · ${market.venue.hours}` : ""}
                            </span>
                          </span>
                          <span className="num" style={{ fontSize: 16, whiteSpace: "nowrap" }}>
                            {fmt(parseDay(market.day))}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {subMethod === "delivery" && (
                <div style={{ marginTop: 12 }}>
                  <input className={subZone ? "done" : "needs"} placeholder="Your ZIP code" value={subZip}
                    maxLength={5} inputMode="numeric" onChange={(e) => setSubZip(e.target.value.replace(/\D/g, ""))} />
                  {subZip.length === 5 && !subZone && (
                    <div className="err" style={{ marginTop: 8 }}>We don&rsquo;t deliver to {subZip}. Choose market pickup instead.</div>
                  )}
                  {subZone && (
                    <div className="card" style={{ padding: 13, marginTop: 8, fontSize: 13.5, lineHeight: 1.55 }}>
                      {subZone.name} — we run {subZone.day_label}, {subZone.window_label}.
                    </div>
                  )}
                </div>
              )}

              <div className="eyebrow" style={{ margin: "26px 0 10px" }}>Your details</div>
              <div style={{ display: "grid", gap: 10 }}>
                <Field placeholder="Name" value={cust.name} onChange={(e) => setCust({ ...cust, name: e.target.value })} />
                <Field placeholder="Phone" type="tel" value={cust.phone} onChange={(e) => setCust({ ...cust, phone: e.target.value })} />
                <Field placeholder="Email — for your card link" type="email" value={cust.email} onChange={(e) => setCust({ ...cust, email: e.target.value })} />
                {subMethod && subMethod !== "market" && (
                  <Field placeholder="Address" value={cust.address} onChange={(e) => setCust({ ...cust, address: e.target.value })} />
                )}
              </div>

              <button className="btn solid" style={{ width: "100%", padding: 16, marginTop: 18, fontSize: 15.5 }}
                disabled={!subOK} onClick={join}>
                {busy ? "Signing you up…" : subOK ? `Start ${p.name} — ${money(p.price)} per box` : "Fill in your details"}
              </button>
              <div style={{ fontSize: 12, color: c.brown, marginTop: 10, textAlign: "center", lineHeight: 1.55 }}>
                Nothing is charged until you add a card. Skip or cancel any time.
              </div>
            </>
          )}
          <div style={{ height: 40 }} />
        </div>
      </div>
    );
  }

  /* ================= ABOUT ================= */
  if (view === "about") return (
    <About
      Header={Header}
      onBack={() => setView("shop")}
      onSearch={() => setView("find")}
      onContact={() => setView("help")}
    />
  );

  /* ================= POLICY ================= */
  if (view === "policy") return <Policy Header={Header} onBack={() => setView("shop")} shipOver={cat.shipFreeOver} shipFlatFee={cat.shipFlatFee} minutes={cat.cancelMinutes} />;

  /* ================= SHOP ================= */
  return (
    <div className={`nf ${marketMode?"nf-market-page":""}`}><style>{CSS}</style>
      {marketMode&&marketAddedToast&&<div role="status" aria-live="polite" style={{position:"fixed",top:"calc(88px + env(safe-area-inset-top, 0px))",left:"50%",transform:"translateX(-50%)",zIndex:360,width:"max-content",maxWidth:"calc(100vw - 32px)",boxSizing:"border-box",display:"flex",alignItems:"center",gap:10,padding:"11px 16px",borderRadius:12,background:"#191919",color:"#fff",boxShadow:"0 4px 16px #0003",pointerEvents:"none",fontFamily:"system-ui,sans-serif"}}><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="#a8e1b2" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg><div><strong style={{display:"block",fontSize:14}}>Item added to cart</strong><span style={{fontSize:12}}>{marketAddedToast.name} · {marketAddedToast.detail}</span></div></div>}
      {marketMode ? (
        !cartOpen && !checkoutOpen && !reviewOpen && <button type="button" aria-label={`Open cart with ${marketCartCount} items`} aria-expanded={cartOpen} onClick={()=>cartOpen?setCartOpen(false):openMarketCart()} className="nf-market-cart-pill"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 1.9-1.4L21 7H6"/><circle cx="10" cy="20" r="1.2"/><circle cx="18" cy="20" r="1.2"/></svg><span>{marketCartCount}</span></button>
      ) : <>
      <Header big right={nav} />
      {scrollSizeBar && !cartOpen && !checkoutOpen && !reviewOpen && !typeInfo && !menuOpen && !accountMenuOpen && (
        <div className="nf-sticky-size-switcher nf-scroll-size-switcher" style={{"--nf-scroll-top": scrollSizeBar.top+"px"}}>
          <div className="nf-sticky-size-inner">
            <div className="nf-sticky-size-label">
              <span>Jar Size</span><strong>{sizeOf(pickSize).label}</strong>
            </div>
            <div className="nf-sticky-size-options" role="group" aria-label="Choose jar size while scrolling">
              {shopSizes.map(s => (
                <button key={s.id} type="button" className={`nf-sticky-size-button ${pickSize === s.id ? "selected" : ""}`}
                  aria-pressed={pickSize === s.id} onClick={() => { preserveShopScroll(); setPickSize(s.id); }}>
                  <strong>{s.label}</strong><span>{money(s.price)}</span>
                </button>
              ))}
              <a href="/bulk-honey" className="nf-sticky-size-button" onClick={(event) => handlePublicLink(event, "bulkHoney")}>
                <strong>Half Gallon</strong><span>6 lb →</span>
              </a>
            </div>
          </div>
        </div>
      )}
      <GiftsHomepageFeature
        onHoliday={() => setView("holidayGifts")}
        onBusiness={() => { window.location.assign("/white-label"); }}
      />

      </>}
      {typeInfo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Regular and Spun honey comparison"
          onClick={() => setTypeInfo(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 300,
            background: "rgba(27,16,5,.55)",
            display: "grid",
            placeItems: "center",
            overflow: "hidden",
            padding: 12,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#FFF",
              borderRadius: 12,
              width: "100%",
              maxWidth: 520,
              maxHeight: "calc(100dvh - 24px)",
              overflowX: "hidden",
              overflowY: "auto",
              WebkitOverflowScrolling: "touch",
              overscrollBehavior: "contain",
              padding: 20,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <div className="display" style={{ fontSize: 27 }}>SAME HONEY.<br />DIFFERENT TEXTURE.</div>
              <button className="btn ghost" aria-label="Close" onClick={() => setTypeInfo(false)}
                style={{ fontSize: 22, width: 36, height: 36, color: c.tan }}>×</button>
            </div>
            {TYPES.map((t) => (
              <div key={t.id} className="card" style={{ padding: 15, marginBottom: 10,
                borderColor: pickType === t.id ? c.amber : "#E2D6C4", background: pickType === t.id ? "#FFFBF0" : "#FFF" }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                  <span className="display" style={{ fontSize: 24 }}>{t.name.toUpperCase()}</span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: c.amber }}>{t.tagline}</span>
                </div>
                <p style={{ fontSize: 14, lineHeight: 1.6, margin: "7px 0 0" }}>{t.what}</p>
                <p style={{ fontSize: 13.5, lineHeight: 1.6, margin: "9px 0 0", color: c.darkBrown }}>
                  <strong>Best for:</strong> {t.use}
                </p>
                <p style={{ fontSize: 12.5, lineHeight: 1.6, margin: "9px 0 0", color: c.brown }}>{t.note}</p>
                <button className={`btn ${pickType === t.id ? "on" : "solid"}`} style={{ width: "100%", padding: 11, marginTop: 12, fontSize: 13.5 }}
                  onClick={() => { setPickType(t.id); setTypeInfo(false); }}>
                  {pickType === t.id ? `${t.name} — selected ✓` : `Shop ${t.name}`}
                </button>
              </div>
            ))}
            <p style={{ fontSize: 13, lineHeight: 1.6, color: c.brown, textAlign: "center", margin: 0 }}>
              Still torn? Get one of each. Every flavor and size comes both ways.
            </p>
          </div>
        </div>
      )}

      {!marketMode && <section className="nf-showcase">
        <div className="nf-wrap">
          <div className="nf-promo-grid">
            <article className="nf-promo-card nf-bundle-promo-card">
              <img src="/nf-bundles.png" alt="NectarFusions honey bundle" />
              <div className="nf-promo-copy">
                <h2 className="nf-promo-title">Honey Bundles</h2>
                <p className="nf-promo-text">More jars. More flavor. More to love.</p>
                <button className="nf-promo-action"
                  onClick={() => document.getElementById("order-section")?.scrollIntoView({ behavior: "smooth" })}>
                  Shop Bundles →
                </button>
              </div>
            </article>

            <article className="nf-promo-card nf-drizzle-promo-card">
              <img src="/nf-drizzle.png" alt="Honey drizzling from a NectarFusions jar" />
              <div className="nf-promo-copy">
                <h2 className="nf-promo-title">Drizzle on Something Good</h2>
                <p className="nf-promo-text">From toast to tea—honey makes it better.</p>
                <button className="nf-promo-action"
                  onClick={() => setView("subscribe")}>
                  Join the Honey Club →
                </button>
              </div>
            </article>
          </div>


          <section className="nf-type-selector-section">
            <div className="nf-wrap">
              <div className="nf-section-row nf-type-section-heading">
                <div>
                  <div className="nf-modern-kicker">Choose your texture</div>
                  <h2 className="nf-section-title">Regular or Spun?</h2>
                </div>
                <button
                  type="button"
                  className="nf-type-info-link"
                  onClick={() => setTypeInfo(true)}
                >
                  What&rsquo;s the difference?
                </button>
              </div>

              <div className="nf-type-choice-grid">
                {[
                  ...TYPES,
                  {
                    id: "undecided",
                    name: "Not Sure",
                    tagline: "Decide in review",
                  },
                ].map((t) => {
                  const unavailable = t.id === "spun" && !spunEnabled;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className={`nf-type-choice-card ${pickType === t.id ? "selected" : ""} ${unavailable ? "unavailable" : ""}`}
                      aria-disabled={unavailable}
                      onClick={() => {
                        if (unavailable) {
                          setTypeNotice(spunUnavailableMessage);
                          return;
                        }

                        preserveShopScroll();
                        setPickType(t.id);
                        setTypeNotice(
                          t.id === "undecided"
                            ? "No worries. Add the flavors you want now, then choose Regular or Spun for each jar when you review your order."
                            : ""
                        );
                      }}
                    >
                      <span className="nf-type-choice-icon">
                        {t.id === "regular" ? <RegularTextureIcon size={36} color="#147FBE" /> :
                          t.id === "spun" ? <SpunTextureIcon size={36} color="#147FBE" /> :
                          <NotSureTextureIcon size={36} color="#147FBE" />}
                      </span>
                      <span>
                        <strong>{t.name}</strong>
                        <small>{unavailable ? "Temporarily unavailable" : t.tagline}</small>
                      </span>
                    </button>
                  );
                })}
              </div>

              {typeNotice && (
                <div className="nf-type-notice" role="status">
                  <span>{typeNotice}</span>
                  <button type="button" onClick={() => setTypeNotice("")} aria-label="Dismiss message">×</button>
                </div>
              )}
            </div>
          </section>


        </div>
      </section>}

      <div className={`nf-wrap nf-order-shell ${marketMode?"nf-market-shell":""}`} id="order-section" style={marketMode?{paddingTop:12,paddingBottom:24,maxWidth:640}:undefined}>
        <div className="nf-order-panel">
          {err && <div className="err" style={{ marginBottom: 16 }}>{err}</div>}

        {!marketMode && <>
        <button className="card nf-club-card" onClick={() => setView("subscribe")}
          style={{ width: "100%", padding: "13px 15px", marginBottom: 24, cursor: "pointer", textAlign: "left",
            display: "flex", alignItems: "center", gap: 11, borderColor: c.gold, background: "#FFFBF0" }}>
          <Logo size={32} />
          <span style={{ flex: 1, fontSize: 13.5, lineHeight: 1.5 }}>
            <strong>Join the Honey Club</strong> — shelf price, free delivery, bonus jar every third box.
          </span>
          <span className="num" style={{ fontSize: 20, color: c.amber }}>→</span>
        </button>

        <section
          className="nf-bundle-builder"
          style={{
            border: "2px solid #F7C41C",
            background: "linear-gradient(180deg, #FFFDF7 0%, #FFF8E7 100%)",
            boxShadow: "0 16px 38px rgba(74,51,19,.08)",
          }}
        >
          <div style={{ marginBottom: 20 }}>
            <div className="nf-modern-kicker">Build your order</div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
                marginTop: 3,
              }}
            >
              <div
                className="display"
                style={{
                  fontSize: "clamp(32px,4vw,48px)",
                  lineHeight: .95,
                  color: "#082C5C",
                }}
              >
                4 OZ BUNDLE
                <span style={{ color: "#5A9BCB" }}>
                  {" "}· {B.count} FOR {money(B.price)}
                </span>
              </div>

              <div
                style={{
                  padding: "7px 11px",
                  borderRadius: 999,
                  background: "#FFF3BF",
                  border: "1px solid #E8B11D",
                  color: "#815300",
                  fontSize: 10.5,
                  fontWeight: 900,
                  letterSpacing: ".08em",
                  whiteSpace: "nowrap",
                }}
              >
                BUNDLE & SAVE
              </div>
            </div>

            <div
              style={{
                marginTop: 8,
                fontSize: 14,
                color: c.brown,
                lineHeight: 1.55,
              }}
            >
              <strong style={{ color: "#082C5C", fontSize: 18, fontWeight: 900 }}>
                MIX ANY 3 FLAVORS
              </strong>
            </div>

            <div
              className="nf-modern-kicker"
              style={{ marginTop: 20, marginBottom: 8 }}
            >
              Choose your jar size
            </div>
          </div>


          <div className={`nf-bundle-grid ${pickSize !== B.size ? "size-only" : ""}`}>
            <div className="nf-size-stack">
              {shopSizes.map((s) => (
                <button
                  key={s.id}
                  className={`btn ${pickSize === s.id ? "on" : ""}`}
                  onClick={() => {
                    preserveShopScroll();
                    setPickSize(s.id);
                  }}
                  style={{
                    textAlign: "left", display: "grid", gridTemplateColumns: "1fr auto",
                    alignItems: "center", gap: 10, padding: "14px 15px",
                    borderWidth: pickSize === s.id ? 2 : 1,
                    boxShadow: pickSize === s.id ? "0 8px 20px rgba(230,155,0,.12)" : "none",
                  }}
                >
                  <span>
                    <div className="display" style={{ fontSize: 29 }}>{s.label}</div>
                    <div style={{ fontSize: 13, fontWeight: 700, opacity: .72 }}>{money(s.price)}</div>
                  </span>
                  <span
                    style={{
                      fontSize: 14,
                      fontWeight: 900,
                      color: pickSize === s.id ? "#082C5C" : c.amber,
                      textAlign: "right",
                      lineHeight: 1.15,
                    }}
                  >
                    Choose infusion<br />flavor →
                  </span>
                </button>
              ))}
              <a href="/bulk-honey" className="btn nf-half-gallon-size-link"
                onClick={(event) => handlePublicLink(event, "bulkHoney")}
                style={{textAlign:"left",display:"grid",gridTemplateColumns:"1fr auto",alignItems:"center",gap:10,padding:"14px 15px",textDecoration:"none"}}
              >
                <span>
                  <div className="display" style={{fontSize:29}}>Half Gallon</div>
                  <div style={{fontSize:13,fontWeight:700,opacity:.72}}>6 lb honey</div>
                </span>
                <span aria-hidden="true" style={{fontSize:14,fontWeight:900,color:c.amber}}>Shop →</span>
              </a>
            </div>

            {pickSize === B.size ? (
              <div
                className="nf-bundle-visual"
                style={{
                  minHeight: 0,
                  padding: 26,
                  borderRadius: 18,
                  border: "2px solid #F2B400",
                  background: "linear-gradient(135deg, #FFF2B8 0%, #FFFDF5 58%, #FFE994 100%)",
                  boxShadow: "0 14px 34px rgba(166,108,0,.18)",
                  display: "block",
                }}
              >
                <div className="nf-bundle-copy" style={{ width: "100%" }}>
                  <div className="nf-modern-kicker" style={{ marginBottom: 5 }}>Build your bundle</div>
                  <strong>MIX ANY THREE 4 OZ JARS</strong>
                  <p>Choose any three flavors below. Regular and Spun both count.</p>
                  <div className="nf-bundle-progress">
                    {price.jars % B.count === 0 && price.jars > 0 ? (
                      <div className="nf-bundle-complete-message">
                        <span className="nf-bundle-complete-icon" aria-hidden="true">
                          <svg viewBox="0 0 64 64" fill="none">
                            <path d="M18 18h28l4 7v24c0 5-4 9-9 9H23c-5 0-9-4-9-9V25l4-7Z" />
                            <path d="M22 18v-6h20v6" />
                            <path d="M22 37l7 7 14-16" />
                          </svg>
                        </span>
                        <span>
                          <b>{price.bundles} bundle{price.bundles > 1 ? "s" : ""} complete.</b><br />
                          Add another jar to begin the next one.
                        </span>
                      </div>
                    ) : (
                      <><b>{price.jars % B.count}/{B.count} jars added.</b><br />Add {B.count - (price.jars % B.count)} more to complete the bundle.</>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="nf-nonbundle-note">
                Bundle pricing applies only to 4 oz jars. Choose your size and continue to flavors below.
              </div>
            )}
          </div>
          <div className="nf-order-gift-links">
            <a href="/gifts/holiday" className="btn ghost" onClick={(event) => handlePublicLink(event, "holidayGifts")}>
              <span>Holiday Gifts</span><span aria-hidden="true">→</span>
            </a>
            <a href="/special-events" className="btn ghost" onClick={(event) => handlePublicLink(event, "eventGateway")}>
              <span>Event Gifts</span><span aria-hidden="true">→</span>
            </a>
          </div>
        </section>
        </>}

        {marketMode && (marketGifts ? <section className="card" aria-label="Holiday gift sets" style={{padding:16,marginBottom:16}}>
          <button type="button" className="btn ghost" style={{minHeight:44,marginBottom:12}} onClick={()=>{if(marketGiftPanel){setMarketBearLot(null);setMarketGiftPanel("");setMarketBearScanMode(false);setMarketBearScan("");setMarketBearFlavor("");setMarketBearSize("");}else marketHome();}}>← Back</button>
          <h1 style={{fontSize:24,margin:"0 0 12px"}}>{marketGiftPanel==="bears"?"Holiday Bear Gift Sets":marketGiftPanel==="tins"?"Holiday Gift Tins":"Holiday Gift Sets"}</h1>
          {!marketGiftPanel&&<div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:12}}>
            {[["bears","Holiday Bear Gift Sets","/images/gifts/holiday-gift-banner.webp"],["tins","Holiday Gift Tins","/images/gifts/holiday-tin-selection.webp"]].map(([key,title,image])=><button type="button" key={key} onClick={()=>{setMarketGiftPanel(key);setErr(null);}} style={{display:"grid",gap:8,textAlign:"center",background:"white",border:"1px solid #E4D9C8",borderRadius:12,padding:8,fontSize:15,fontWeight:800,cursor:"pointer"}}><img src={image} alt="" style={{width:"100%",aspectRatio:"1/1",objectFit:"cover",borderRadius:8}}/>{title}</button>)}
          </div>}
          {marketGiftPanel==="bears"&&<div style={{display:"grid",gap:12}}>
            <img src="/images/gifts/6oz-holiday-box.webp" alt="Honey bear gift box with wooden dipper" style={{width:"100%",maxHeight:260,objectFit:"contain",borderRadius:12}}/>
            <button className="btn" type="button" style={{minHeight:46,width:"100%"}} onClick={()=>setMarketBearScanMode(v=>!v)}>{marketBearScanMode?"Close scanner":"Scan gift bear"}</button>
            {marketBearScanMode&&<MarketProductSearch query="" scanned={false} onQuery={handleBearScan} markets={[]} selected={null} status="ready" onSelect={()=>{}} giftScanOnly autoScan/>}
            {marketBearScan&&<p role="status" style={{margin:0,fontSize:14}}>Gift bear scanned.{marketBearLot?" Lot "+marketBearLot.code+" · matched size and flavor.":" Confirm size and flavor below."} {marketBearLot&&<button type="button" className="btn ghost" onClick={()=>{setMarketBearLot(null);setMarketBearScan("");setMarketBearFlavor("");setMarketBearSize("");}}>Clear scan</button>}</p>}
            {err&&!cartOpen&&<p role="alert" className="err">{err}</p>}
            <label style={{fontWeight:700,fontSize:14}}>Choose size<select style={{display:"block",width:"100%",minHeight:46,fontSize:16,marginTop:5}} value={marketBearSize} disabled={Boolean(marketBearLot)} onChange={e=>{setMarketBearSize(e.target.value);if(e.target.value!=="gift-bear-6oz")setMarketBearFlavor("original");}}><option value="">Select size</option><option value="gift-bear-6oz">6 oz Gift Set · $28.99</option><option value="gift-bear-13oz">13 oz Gift Set · {money(sizeOf("gift-bear-13oz").price)}</option><option value="pair">Raw + Cranberry Gift Set · $38.99</option></select></label>
            {marketBearSize&&marketBearSize!=="pair"&&<label style={{fontWeight:700,fontSize:14}}>Choose flavor<select style={{display:"block",width:"100%",minHeight:46,fontSize:16,marginTop:5}} value={marketBearFlavor} disabled={Boolean(marketBearLot)} onChange={e=>setMarketBearFlavor(e.target.value)}><option value="">Select flavor</option><option value="original">Raw Michigan Honey</option>{marketBearSize==="gift-bear-6oz"&&<option value="wild cranberry">Cranberry Infused Honey</option>}</select></label>}
            {marketBearSize&&(()=>{
              const f=cat.flavors.find(f=>f.active!==false&&marketNormalize(f.name)===marketBearFlavor);
              const scanned=f&&marketBearScanAllowed(f,marketBearSize,"regular");
              const used=cart.filter(x=>x.flavor_id===f?.id&&x.size_id===marketBearSize&&x.type==="regular").reduce((n,x)=>n+x.qty,0);
              const pairReady=["original","wild cranberry"].every(name=>{const x=cat.flavors.find(f=>f.active!==false&&marketNormalize(f.name)===name);return x&&flavorAvailableForType(x,"gift-bear-6oz","regular")&&inventoryLimit(x.id,"gift-bear-6oz","regular")>cart.filter(y=>y.flavor_id===x.id&&y.size_id==="gift-bear-6oz"&&y.type==="regular").reduce((n,y)=>n+y.qty,0);});
              const available=marketBearSize==="pair"?pairReady:Boolean(f&&isAllowedGiftFlavor(marketBearSize,f.name)&&(scanned||(flavorAvailableForType(f,marketBearSize,"regular")&&inventoryLimit(f.id,marketBearSize,"regular")>used)));
              const giftPrice=marketBearSize==="pair"?38.99:marketBearSize==="gift-bear-6oz"?28.99:sizeOf(marketBearSize).price;
              const add=()=>{if(!available)return;if(marketBearSize==="pair")setCart(lines=>changeBearPair(lines,1));else addJar(f,marketBearSize,"regular",{giftWrap:marketBearSize==="gift-bear-6oz",boxed:marketBearSize==="gift-bear-6oz",marketBearGift:marketBearSize==="gift-bear-13oz",marketScanned:Boolean(scanned)});};
              return <><strong style={{fontSize:19}}>{money(giftPrice)}</strong><p style={{fontSize:13,margin:0}}>{scanned?"Available at market · scanned gift":available?"Ready to add to your cart":marketBearFlavor||marketBearSize==="pair"?"Currently unavailable":"Select a flavor"}.</p><button className="btn solid" type="button" disabled={!available||busy} style={{minHeight:48,width:"100%"}} onClick={()=>{add();marketGiftFinish();}}>Add to cart &amp; checkout</button><button className="btn" type="button" disabled={!available||busy} style={{minHeight:46,width:"100%"}} onClick={()=>{add();marketHome();}}>Add &amp; shop more</button></>;
            })()}
          </div>}
          {marketGiftPanel==="tins"&&<div style={{display:"grid",gap:12}}>
          {[
            ["gift-tin-red-tartan","Red Tartan Gift Tin","/images/gifts/tin-red-tartan.webp"],
            ["gift-tin-winter-holly","Winter Holly Gift Tin","/images/gifts/tin-holly-christmas.webp"],
            ["gift-tin-candy-cane-green","Candy Cane Green Gift Tin","/images/gifts/tin-candy-cane.webp"]
          ].map(([sizeId,title,image])=>{
            const size=cat.sizes.find(s=>s.id===sizeId);
            const flavor=cat.flavors.find(f=>f.active!==false&&marketNormalize(f.name)==="original");
            if(!size||!flavor)return null;
            const row=flavor.stock?.[sizeId+":regular"];
            const used=cart.filter(x=>x.flavor_id===flavor.id&&x.size_id===sizeId&&x.type==="regular").reduce((n,x)=>n+x.qty,0);
            const remaining=row?.in_stock===true&&row.on_hand!=null&&Number.isInteger(Number(row.on_hand))?Math.max(0,Number(row.on_hand)-used):0;
            const options={tinAssortment:"Holiday Honey Assortment",...(marketTinOptions[sizeId]||{})};
            const add=()=>addJar(flavor,sizeId,"regular",options);
            return <article key={sizeId} style={{border:"1px solid #e4d9c8",borderRadius:12,padding:12,display:"grid",gridTemplateColumns:"86px minmax(0,1fr)",gap:12,alignItems:"center"}}>
              <img src={image} alt={title} loading="lazy" style={{width:86,height:86,objectFit:"contain",borderRadius:8}}/>
              <div style={{minWidth:0}}><strong>{title}</strong><p style={{fontSize:13,margin:"6px 0"}}><b>{money(size.price)}</b> · {remaining?remaining+" available":"Sold out"}</p>
              <label style={{fontSize:12}}>Honey containers<select style={{width:"100%",minHeight:44,fontSize:16}} value={options.tinContainer||""} onChange={e=>setMarketTinOptions(prev=>({...prev,[sizeId]:{tinContainer:e.target.value}}))}><option value="">Choose containers</option>{["2 oz glass hexagon jars","2 oz plastic bears"].map(v=><option key={v}>{v}</option>)}</select></label>
              <button className="btn solid" type="button" disabled={!remaining||!options.tinContainer||busy} style={{width:"100%",minHeight:44,whiteSpace:"normal",marginTop:8}} onClick={()=>{add();marketGiftFinish();}}>Add to cart &amp; checkout</button>
              <button className="btn ghost" type="button" disabled={!remaining||!options.tinContainer||busy} style={{width:"100%",minHeight:44,whiteSpace:"normal"}} onClick={()=>{add();marketHome();}}>Add &amp; shop more</button></div>
            </article>;
          })}
          </div>}
        </section> : <>
          <MarketProductSearch key={marketSearchVersion} autoScan={!marketAddedToast&&!marketBrowse} paused={cartOpen||checkoutOpen||reviewOpen||Boolean(typeInfo)||marketBrowse} query={marketProductName} scanned={Boolean(marketScannedName)} onQuery={changeMarketQuery} markets={activeMarkets} selected={marketEntry} onSelect={setSelectedMarketId} status={marketStatus} onGifts={()=>{setMarketGifts(true);setMarketGiftPanel("");setErr(null);window.scrollTo(0,0);}}/>
          {marketSearching && marketShelf.length>0 && <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:12}} aria-label="Honey texture">
            {TYPES.map(t=><button key={t.id} type="button" className={`btn ${pickType===t.id?"on":""}`} disabled={(t.id==="spun"&&!spunEnabled&&!marketScannedName)||Boolean(marketScannedLot&&t.id!==marketScannedLot.texture)} onClick={()=>setPickType(t.id)}>{t.name}</button>)}
          </div>}
        </>)}
        {marketMode && marketSearching && marketShelf.length>0 && <div className="nf-sticky-size-switcher nf-market-size-switcher">
          <div className="nf-sticky-size-inner">
            <div className="nf-sticky-size-label">
              <span>Jar Size</span>
              <strong>{sizeOf(pickSize).label}</strong>
            </div>

            <div
              className="nf-sticky-size-options"
              role="group"
              aria-label="Choose jar size"
            >
              {marketJarSizes.filter(s=>!marketScannedLot||s.id===marketScannedLot.sizeId).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`nf-sticky-size-button ${
                    pickSize === s.id ? "selected" : ""
                  }`}
                  aria-pressed={pickSize === s.id}
                  onClick={() => {
                    preserveShopScroll();
                    setPickSize(s.id);
                  }}
                >
                  <strong>{s.label}</strong>
                  <span>{money(s.price)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>}

        {!marketMode && <div className="nf-top-picks-after-builder">
          <div className="nf-section-row">
            <h2 className="nf-section-title">Top Picks</h2>
            <div className="nf-section-note">Customer favorites</div>
          </div>

          <div className="nf-top-grid">
            {(cat.topPicks?.length
              ? cat.topPicks
                  .filter(
                    (pick) =>
                      pick.active !== false &&
                      pick.flavor_id
                  )
                  .map((pick) => {
                    const flavor = cat.flavors.find((item) => item.id === pick.flavor_id);
                    return flavor ? { ...pick, flavor } : null;
                  })
                  .filter(Boolean)
              : [
                  ["Blueberry", "/nf-top-blueberry.png", "Best Seller"],
                  ["Cinnamon", "/nf-top-cinnamon.png", "Warm & Cozy"],
                  ["Jalapeño Lime", "/nf-top-jalapeno-lime.png", "Bright & Bold"],
                  ["Hot Thai Pepper", "/nf-top-hot-thai.png", "Bring the Heat"],
                ].map(([name, image_url, tagline]) => {
                  const flavor = cat.flavors.find((item) => item.name.toLowerCase() === name.toLowerCase());
                  return flavor ? { flavor, image_url, tagline, active: true } : null;
                }).filter(Boolean)
            ).map((pick) => {
              const flavor = pick.flavor;
              const image =
                pick.image_url || flavorImage(flavor);
              const sizeInventory =
                topPickInventoryFor(flavor);
              const selectedInventory =
                sizeInventory.find(
                  (size) => size.id === pickSize
                );
              const availableSizes =
                sizeInventory.filter(
                  (size) => size.available
                );
              const allSizesSoldOut =
                availableSizes.length === 0;
              const selectedSizeSoldOut =
                !selectedInventory?.available;
              const selectedSizeCartLimitReached =
                selectedInventory?.cartLimitReached === true;
              const topPickQuantityInCart =
                selectedInventory?.quantityInCart ?? 0;
              const topPickCartIndex = cart.findIndex(
                (item) =>
                  item.flavor_id === flavor.id &&
                  item.size_id === pickSize &&
                  item.type === pickType
              );
              const topPickCanAdd =
                selectedInventory?.available === true;
              const anySizeCartLimitReached =
                sizeInventory.some(
                  (size) =>
                    size.cartLimitReached
                );
              const selectedCount =
                selectedInventory?.remaining ?? null;
              const limitedDisplayCount =
                selectedSizeSoldOut
                  ? 0
                  : selectedCount;
              const availableSizeLabels =
                availableSizes
                  .map((size) => size.label)
                  .join(" · ");

              return (
                <article
                  key={flavor.id}
                  className={`nf-top-card ${
                    pick.limited === true
                      ? "nf-top-card-limited"
                      : ""
                  } ${
                    selectedSizeSoldOut
                      ? "nf-top-card-size-sold-out"
                      : ""
                  } ${
                    allSizesSoldOut
                      ? "nf-top-card-all-sold-out"
                      : ""
                  }`}
                  aria-label={`${flavor.name} Top Pick`}
                >
                  {pick.limited === true && (
                    <span className="nf-top-limited-badge">
                      {pick.limited_label ||
                        "Limited Release"}
                    </span>
                  )}

                  {pick.limited !== true && (
                    <div className="nf-top-name nf-top-name-above">
                      {flavor.name}
                    </div>
                  )}

                  <div className="nf-top-image-shell">
                    {image ? (
                      <img
                        src={image}
                        alt={`${flavor.name} infused honey`}
                      />
                    ) : (
                      <div
                        className="nf-top-image-placeholder"
                        style={{ background: flavor.hex }}
                      >
                        {flavor.name}
                      </div>
                    )}

                    {selectedSizeSoldOut && (
                      <div
                        className={`nf-top-sold-out-overlay ${
                          selectedSizeCartLimitReached
                            ? "cart-limit"
                            : ""
                        }`}
                        aria-label={
                          allSizesSoldOut
                            ? `${flavor.name} is sold out`
                            : `${flavor.name} is sold out in ${selectedInventory?.label || sizeOf(pickSize).label}`
                        }
                      >
                        <strong>
                          {selectedSizeCartLimitReached
                            ? `All ${
                                selectedInventory?.label ||
                                sizeOf(pickSize).label
                              } in your cart`
                            : allSizesSoldOut
                              ? "Sold Out"
                              : `Sold Out in ${
                                  selectedInventory?.label ||
                                  sizeOf(pickSize).label
                                }`}
                        </strong>

                        {!allSizesSoldOut && (
                          <span>
                            Available in{" "}
                            {availableSizeLabels}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {pick.limited === true && (
                    <div className="nf-top-name">
                      {flavor.name}
                    </div>
                  )}

                  <div className="nf-top-tagline">
                    {pick.tagline || "Customer favorite"}
                  </div>

                  <div
                    className="nf-top-selected-price"
                    aria-label="Selected jar size price"
                  >
                    {sizeOf(pickSize).label}{" "}
                    <strong>{money(sizeOf(pickSize).price)}</strong>
                  </div>

                  {pick.limited !== true && selectedCount !== null && selectedCount > 0 && selectedCount <= 5 && (
                    <div style={{ marginTop: 6, fontSize: 10.5, fontWeight: 800, color: "#9A5C00" }}>
                      Low stock · only {selectedCount} left in {selectedInventory?.label || sizeOf(pickSize).label}
                    </div>
                  )}

                  {pick.limited === true && (
                    <div className="nf-top-limited-copy">
                      {pick.limited_message && (
                        <span className="nf-top-limited-message">
                          {pick.limited_message.startsWith("Small batch.") ? (
                            <>
                              <b>Small batch.</b>
                              <span>
                                {pick.limited_message
                                  .slice("Small batch.".length)
                                  .trim()}
                              </span>
                            </>
                          ) : (
                            pick.limited_message
                          )}
                        </span>
                      )}

                      <div className="nf-top-limited-size-label">
                        {selectedInventory?.label ||
                          sizeOf(pickSize).label}{" "}
                        selected
                      </div>

                      {limitedDisplayCount === null ? (
                        <div className="nf-top-limited-untracked">
                          Available in this size
                        </div>
                      ) : (
                        <div
                          className="nf-top-limited-countdown"
                          aria-label={`Only ${limitedDisplayCount} ${
                            limitedDisplayCount === 1
                              ? "jar remains"
                              : "jars remain"
                          } in ${
                            selectedInventory?.label ||
                            sizeOf(pickSize).label
                          }`}
                        >
                          <span className="nf-top-limited-count-label">
                            Only
                          </span>

                          <strong className="nf-top-limited-count-number">
                            {limitedDisplayCount}
                          </strong>

                          <span className="nf-top-limited-count-unit">
                            {limitedDisplayCount === 1
                              ? "jar remains"
                              : "jars remain"}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="nf-top-price">
                    {allSizesSoldOut
                      ? anySizeCartLimitReached
                        ? "All available quantities are in your cart"
                        : "Currently sold out"
                      : selectedSizeSoldOut
                        ? selectedSizeCartLimitReached
                          ? `${
                              selectedInventory?.label ||
                              sizeOf(pickSize).label
                            } limit reached · Available in ${availableSizeLabels}`
                          : `Available in ${availableSizeLabels}`
                        : selectedCount === null
                          ? `${
                              selectedInventory?.label ||
                              sizeOf(pickSize).label
                            } available`
                          : `${
                              selectedInventory?.label ||
                              sizeOf(pickSize).label
                            } · ${selectedCount} available`}
                  </div>

                  {topPickQuantityInCart > 0 &&
                  topPickCartIndex > -1 ? (
                    <div className="nf-pick-controls nf-top-pick-controls">
                      <button
                        type="button"
                        className="nf-pick-qty-btn"
                        aria-label={`Remove one ${flavor.name}`}
                        onClick={() => {
                          preserveShopScroll();
                          setCartOpen(false);
                          bump(topPickCartIndex, -1);
                        }}
                      >
                        −
                      </button>

                      <div className="nf-pick-qty">
                        {topPickQuantityInCart}
                      </div>

                      <button
                        type="button"
                        className="nf-pick-qty-btn"
                        aria-label={`Add another ${flavor.name}`}
                        disabled={!topPickCanAdd}
                        onClick={() => {
                          preserveShopScroll();
                          setCartOpen(false);
                          if (topPickCanAdd) {
                            bump(topPickCartIndex, 1);
                          }
                        }}
                      >
                        +
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="nf-pick-add nf-top-pick-add"
                      disabled={allSizesSoldOut}
                      onClick={() =>
                        openTopPickFlavor(
                          flavor,
                          sizeInventory
                        )
                      }
                    >
                      {allSizesSoldOut
                        ? "Unavailable"
                        : selectedSizeSoldOut
                          ? "Choose Available Size"
                          : "Add +"}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </div>}


        {(!marketMode || marketSearching) && <>
        <div
          id={marketMode?"nf-market-results":undefined}
          className="nf-section-row nf-flavor-section-row"
          style={{ marginTop: 30 }}
        >
          <div>
            <h2 className="nf-section-title">{marketMode ? (marketBrowse?"Explore flavors":"Search results") : "Pick Your Flavors"}</h2>
            <div className="nf-section-note" style={{ marginTop: 4 }}>
              Adding {sizeOf(pickSize).label} · {typeName(pickType)}
            </div>
          </div>
          <div className="nf-section-note">{marketShelf.length} flavors</div>
        </div>

        {marketShelf.length === 0 ? (
          <div className="card" style={{ padding: 22, textAlign: "center", color: c.tan, fontSize: 14 }}>
            {marketMode && marketProductName.trim() ? "No matching honey. Try another name or clear your search." : "No flavors are available right now."}
          </div>
        ) : (
          <div className="nf-pick-grid">
            {marketShelf.map((f) => {
              const scanned=marketScanAllowed(f,pickSize,pickType);
              const cartIndex = cart.findIndex(
                (x) => x.flavor_id === f.id && x.size_id === pickSize && x.type === pickType && Boolean(x.marketScanned)===Boolean(scanned) && (x.marketLotId||null)===(marketScannedLot?.id||null)
              );
              const inCart = cartIndex > -1 ? cart[cartIndex] : null;
              const limit = scanned ? 99 : inventoryLimit(f.id, pickSize, pickType);
              const quantityInCart = inCart?.qty ?? 0;
              const remainingForCard = limit === null ? null : Math.max(0, limit - quantityInCart);
              const lowStock = !scanned && remainingForCard !== null && remainingForCard > 0 && remainingForCard <= 5;
              const stockAvailable = scanned || flavorAvailableForType(f, pickSize, pickType);
              const canAdd = stockAvailable && (limit === null || quantityInCart < limit);
              const image = flavorImage(f);
              const best = cat.bestSeller === f.name;

              return (
                <article
                  id={`flavor-card-${f.id}`}
                  key={f.id}
                  className={`nf-pick-card ${
                    inCart ? "selected" : ""
                  } ${
                    topPickFocusId === f.id
                      ? "nf-top-pick-target"
                      : ""
                  }`}
                >
                  <div className="nf-pick-image-wrap">
                    {inCart && (
                      <span className="nf-pick-selected-badge">
                        In Your Order · {quantityInCart}
                      </span>
                    )}

                    {image ? (
                      <img className="nf-pick-image" src={image} alt={`${f.name} lid label`} />
                    ) : (
                      <div className="nf-pick-placeholder" style={{ background: f.hex || "#C98C16" }}>
                        {f.name}
                      </div>
                    )}

                    {best && stockAvailable && (
                      <span className="nf-top-badge">Best Seller</span>
                    )}

                    {(!stockAvailable || (limit !== null && quantityInCart >= limit)) && (
                      <div className="nf-pick-overlay">Sold Out</div>
                    )}
                  </div>

                  <div className="nf-pick-body">
                    <div className="nf-pick-name">{f.name}</div>
                    <div
                      style={{
                        marginTop: 5,
                        marginBottom: 5,
                        fontSize: 12,
                        color: c.brown,
                        lineHeight: 1.35,
                      }}
                      aria-label={`${f.name} selected jar size pricing`}
                    >
                      {sizeOf(pickSize).label}{" "}
                      <strong style={{ color: c.darkBrown, fontSize: 13 }}>
                        {money(sizeOf(pickSize).price)}
                      </strong>
                    </div>
                    {lowStock && (
                      <div style={{ marginBottom: 4, fontSize: 10.5, fontWeight: 800, color: "#9A5C00" }}>
                        Low stock · only {remainingForCard} left in this size
                      </div>
                    )}
                    <div className="nf-pick-stock">
                      {scanned ? (marketScannedLot?"Available at market · Lot "+marketScannedLot.code:"Available at market · scanned product") : limit === null
                        ? `${sizeOf(pickSize).label} · ${typeName(pickType)}`
                        : pickType === "undecided"
                          ? `${sizeOf(pickSize).label} · choose texture in review`
                          : `${Math.max(0, limit - quantityInCart)} available`}
                    </div>

                    {marketMode && <MarketServingIdeas name={f.name}/>}
                    {!inCart ? (
                      <button
                        className="nf-pick-add"
                        disabled={!canAdd}
                        onClick={() => canAdd && addJar(f,pickSize,pickType,scanned?{marketScanned:true}:null)}
                      >
                        {canAdd ? "Add +" : "Unavailable"}
                      </button>
                    ) : (
                      <div className="nf-pick-controls">
                        <button
                          className="nf-pick-qty-btn"
                          aria-label={`Remove one ${f.name}`}
                          onClick={() => {
                            preserveShopScroll();
                            setCartOpen(false);
                            bump(cartIndex, -1);
                          }}
                        >
                          −
                        </button>
                        <div className="nf-pick-qty">{quantityInCart}</div>
                        <button
                          className="nf-pick-qty-btn"
                          aria-label={`Add another ${f.name}`}
                          disabled={!canAdd}
                          onClick={() => {
                            preserveShopScroll();
                            setCartOpen(false);
                            if (canAdd) bump(cartIndex, 1);
                          }}
                        >
                          +
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        </>}

        
        {!marketMode && cart.length > 0 && checkoutOpen && (
          <div
            className="nf-checkout-overlay"
            role="dialog"
            aria-modal="true"
            aria-label="Delivery and pickup options"
          >
            <div className="nf-checkout-overlay-shell">
              <header className="nf-checkout-overlay-header">
                <div>
                  <div className="nf-checkout-overlay-kicker">Your order</div>
                  <h2>Delivery &amp; Pickup</h2>
                  <p>Choose how you would like to receive your NectarFusions order.</p>
                </div>
                <button
                  type="button"
                  className="nf-checkout-overlay-back"
                  onClick={() => {
                    setCheckoutOpen(false);
                    setCartOpen(true);
                  }}
                >
                  Back to cart
                </button>
              </header>

              <div className="nf-checkout-overlay-content">
                <section
              id="order-method-section"
              className="nf-fulfillment-section nf-order-anchor"
              style={{
                scrollMarginTop: 100, padding: "22px 18px", border: "2px solid #F7C41C",
                borderRadius: 18, background: "linear-gradient(135deg, #FFFDF6 0%, #FFF4CC 100%)",
                boxShadow: "0 16px 38px rgba(74,51,19,.10)",
              }}
            >
              <div className="nf-modern-kicker">Next step · choose your order method</div>
              <h2 className="nf-fulfillment-title">Delivery &amp; Pickup Options</h2>
              <p className="nf-fulfillment-intro">
                Select how you would like to receive your NectarFusions order.
              </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <button className={`btn ${method === "market" ? "on" : ""}`} onClick={() => setMethod("market")}
                style={{ padding: "15px 13px", textAlign: "left" }}>
                <div className="display" style={{ fontSize: 22 }}>MARKET PICKUP</div>
                <div style={{ fontSize: 12, fontWeight: 600, opacity: .7, marginTop: 2 }}>Free · no minimum</div>
              </button>
              <button
                className={`btn ${method === "delivery" ? "on" : ""}`}
                onClick={() => {
                  setMethod("delivery");
                  setSlot(null);
                  setDeliveryWarningDismissedAt(null);
                }}
                style={{ padding: "15px 13px", textAlign: "left" }}>
                <div className="display" style={{ fontSize: 22 }}>LOCAL DELIVERY</div>
                <div style={{ fontSize: 12, fontWeight: 600, opacity: .7, marginTop: 2 }}>$3 – $5</div>
              </button>
            </div>

            {/* nf-half-gallon-hide-shipping-v1: Shipping is not offered when any 6 lb half-gallon is in cart. */}
            {!hasBulkCart && (
              <button
                type="button"
                id="nf-shipping-method"
                className={`btn nf-shipping-method ${method === "ship" ? "on" : ""}`}
                aria-pressed={method === "ship"}
                onClick={() => setMethod("ship")}
              >
                <span className="display nf-shipping-method-label">SHIPPING</span>
                <span className="nf-shipping-method-detail">
                  {shipsFree
                    ? "FREE Michigan shipping · ships in 2–3 business days"
                    : `${money(cat.shipFlatFee)} flat-rate Michigan shipping · no minimum`}
                </span>
              </button>
            )}
            {hasBulkCart && (
              <div className="nf-shipping-threshold-note" role="status">
                Half-gallon honey is available for <strong>Market Pickup</strong> or <strong>Local Delivery</strong> only.
              </div>
            )}
            {!shipsFree && !hasBulkCart && (
              <div className="nf-shipping-threshold-note" role="status">
                Shipping is <strong>{money(cat.shipFlatFee)} flat</strong> anywhere in Michigan.
                Add <strong>{money(toShip)}</strong> more for free shipping at <strong>{money(cat.shipFreeOver)}</strong>.
              </div>
            )}

            {method === "market" && (
              <div style={{ marginTop: 14 }}>
                {cat.marketDates.length === 0 ? (
                  <div className="card" style={{ padding: 20, textAlign: "center", fontSize: 14, color: c.brown }}>
                    No markets on the calendar right now. Try delivery.
                  </div>
                ) : cat.marketDates.map((m) => (
                  <button key={m.id} className={`btn ${slot?.kind === "market" && slot.m.id === m.id ? "on" : ""}`}
                    onClick={() => setSlot({ kind: "market", m })}
                    style={{ width: "100%", padding: "12px 14px", marginBottom: 7, textAlign: "left",
                      display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <span style={{ minWidth: 0 }}>
                      <span style={{ fontSize: 14.5, fontWeight: 600 }}>{m.venue.name}</span>
                      <span style={{ display: "block", fontSize: 12.5, opacity: .72, marginTop: 2 }}>
                        {m.venue.where_at}{m.venue.hours && ` · ${m.venue.hours}`}
                      </span>
                    </span>
                    <span className="num" style={{ fontSize: 17, whiteSpace: "nowrap" }}>{fmt(parseDay(m.day))}</span>
                  </button>
                ))}
              </div>
            )}

            {method === "delivery" && (
              <div style={{ marginTop: 14 }}>
                <input className={zone ? "done" : "needs"} placeholder="Your ZIP code" value={zip}
                  maxLength={5} inputMode="numeric" onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))} />
                {outOfArea && (
                  <div className="nf-shipping-out-of-area" role="status">
                    <strong>Local delivery isn&rsquo;t available in your area yet.</strong>
                    <div style={{ marginTop: 5 }}>
                      {hasBulkCart
                        ? "Delivery is not available for this ZIP code. Please select Market Pickup for half-gallon honey."
                        : shipsFree
                          ? "Your order qualifies for free shipping to Michigan addresses."
                          : `Choose Michigan shipping for ${money(cat.shipFlatFee)} flat; free at ${money(cat.shipFreeOver)}.`}
                    </div>
                    {!hasBulkCart && (
                      <button
                        type="button"
                        className="btn nf-shipping-switch"
                        onClick={() => {
                          setMethod("ship");
                          document.getElementById("nf-shipping-method")?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }}
                      >
                        Choose Shipping →
                      </button>
                    )}
                  </div>
                )}
                {zone && (
                  <>
                    <div className="card" style={{ padding: 14, marginTop: 10 }}>
                      <div className="eyebrow">{zone.name} · {zone.day_label}</div>
                      <div style={{ fontSize: 13.5, color: c.darkBrown, marginTop: 6, lineHeight: 1.6 }}>
                        {zone.window_label}{sameDayRuleLabel ? ` · ${sameDayRuleLabel}` : ""}<br />
                        {money(zone.fee)} delivery, free over {money(zone.freeOver)} · {money(zone.minimum)} minimum
                      </div>
                    </div>
                    {delivery.sameDayClosed && (
                      <div
                        className="card"
                        role="status"
                        aria-live="polite"
                        style={{
                          padding: 14,
                          marginTop: 10,
                          borderColor: c.amber,
                          background: "#FFFBF0",
                          color: c.darkBrown,
                          fontSize: 13.5,
                          lineHeight: 1.55,
                        }}
                      >
                        <strong>Today&rsquo;s delivery window has closed.</strong>
                        <div style={{ marginTop: 4 }}>
                          Same-day delivery requires at least{" "}
                          <strong>{leadTimeLabel(delivery.leadMinutes)} notice</strong>.
                          {delivery.nextAvailable
                            ? <> The earliest available delivery is <strong>{fmt(delivery.nextAvailable)}</strong>.</>
                            : " Choose the next delivery date when one becomes available."}
                        </div>
                      </div>
                    )}
                    {belowMin && (
                      <div className="err" style={{ marginTop: 10 }}>
                        <strong>{money(price.sub)} merchandise subtotal</strong> — add <strong>{money(zone.minimum - price.sub)}</strong> more to qualify for local delivery.
                        <div style={{ marginTop: 3, fontSize: 12 }}>
                          Delivery fees don&rsquo;t count toward the {money(zone.minimum)} minimum.
                        </div>
                      </div>
                    )}
                    {!belowMin && price.sub < zone.freeOver && (
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: c.amber, marginTop: 10, textAlign: "center" }}>
                        {money(zone.freeOver - price.sub)} more and delivery is free
                      </div>
                    )}
                    <div style={{ marginTop: 12 }}>
                      {slots.length === 0 && (
                        <div className="card" style={{ padding: 16, textAlign: "center", fontSize: 13.5, color: c.brown }}>
                          No delivery days open right now. Try market pickup.
                        </div>
                      )}
                      {slots.map((d, i) => (
                        <button key={i} className={`btn ${slot?.kind === "delivery" && slot.date.getTime() === d.getTime() ? "on" : ""}`}
                          onClick={() => setSlot({ kind: "delivery", date: d })}
                          style={{ width: "100%", padding: "12px 14px", marginBottom: 7, textAlign: "left",
                            display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span className="num" style={{ fontSize: 19 }}>{fmt(d)}</span>
                          <span style={{ fontSize: 12.5, opacity: .7, fontWeight: 600, textAlign: "right" }}>
                            {i === 0 && delivery.sameDayClosed
                              ? `Earliest available · ${zone.window_label}`
                              : zone.window_label}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            </section>

            {slot && (
              <section className="nf-checkout-details-card">
                {!ctaOff && method !== "market" && (
                  <div className="card" style={{ padding: 15, marginTop: 22, background: "#FFFBF0", borderColor: c.gold,
                    display: "flex", alignItems: "flex-start", gap: 11 }}>
                    <Logo size={34} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, lineHeight: 1.55 }}>
                        {fee > 0
                          ? <><strong>Members don&rsquo;t pay the {money(fee)} delivery fee.</strong> Same shelf price, plus a bonus jar every third box.</>
                          : <><strong>Members get a bonus jar every third box</strong> and free delivery with no minimum.</>}
                      </div>
                      <div style={{ display: "flex", gap: 7, marginTop: 10 }}>
                        <button className="btn solid" style={{ padding: "9px 15px", fontSize: 13 }} onClick={() => setView("subscribe")}>Join instead</button>
                        <button className="btn ghost" style={{ padding: "9px 12px", fontSize: 13, color: c.tan }} onClick={() => setCtaOff(true)}>Not now</button>
                      </div>
                    </div>
                  </div>
                )}

            <div id="order-details-section" className="eyebrow nf-order-anchor" style={{ margin: "32px 0 10px" }}>Your details</div>
                <div style={{ display: "grid", gap: 10 }}>
                  <Field placeholder="Name" value={cust.name} onChange={(e) => setCust({ ...cust, name: e.target.value })} />
                  <Field placeholder="Phone — we'll text to confirm" type="tel" value={cust.phone} onChange={(e) => setCust({ ...cust, phone: e.target.value })} />
                  <Field placeholder="Email — for your confirmation" type="email" value={cust.email} onChange={(e) => setCust({ ...cust, email: e.target.value })} />
                  {method !== "market" && (
                    <>
                      <Field placeholder={method === "ship" ? "Shipping address" : "Street address"} value={cust.address}
                        onChange={(e) => setCust({ ...cust, address: e.target.value })} />
                      <Field placeholder="City" value={cust.city}
                        onChange={(e) => setCust({ ...cust, city: e.target.value })} />
                      {method === "ship" && (
                        <>
                          <Field placeholder="Michigan ZIP code" value={zip} maxLength={5} inputMode="numeric"
                            onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))} />
                          {zip.length === 5 && !shippingZipValid && (
                            <div className="err" role="status">Shipping is currently available to Michigan addresses only.</div>
                          )}
                        </>
                      )}
                    </>
                  )}
                  <Field required={false} rows={2}
                    placeholder={method === "delivery" ? "Optional — gate code, porch, shade…" : "Optional — anything we should know?"}
                    value={cust.notes} onChange={(e) => setCust({ ...cust, notes: e.target.value })} />
                  <JarReturnCheckout eligible6={eligible6}
                    requested6={returned6}
                    method={method}
                    onChange={(key, value) => setJarReturnRequest((prev) => ({ ...prev, [key]: value }))} />
                </div>

                {missing.length > 0 && (
                  <div className="card" style={{ padding: "12px 14px", marginTop: 12, background: "#FFFBF0",
                    borderColor: c.amber, fontSize: 13.5, lineHeight: 1.55 }}>
                    Still needed: <strong style={{ color: c.darkBrown }}>{missing.join(", ")}</strong>.
                  </div>
                )}

                <button
                  type="button"
                  className="btn solid nf-details-continue"
                  disabled={!canPlace}
                  onClick={() => {
                    setContinueAttemptKey("");
                    setContinueHelp("");
                    setCartOpen(false);
                    setCheckoutOpen(false);
                    setReviewOpen(true);
                  }}
                >
                  Continue to review order
                </button>
              </section>
            )}
              </div>
            </div>
          </div>
        )}

        {!marketMode && cart.length === 0 && shelf.length > 0 && (
          <div className="nf-empty" style={{ textAlign: "center", color: c.tan }}>
            <div className="display" style={{ fontSize: 28, color: c.darkBrown }}>YOUR HONEY BOX IS WAITING</div>
            <div style={{ fontSize: 14, marginTop: 7 }}>Choose your first flavor to begin.</div>
          </div>
        )}

        </div>

        {marketMode ? (!marketGifts && <MarketBeeRating />) : <>
        <ReviewHomeCard
          onRead={() => setView("reviews")}
          onLeave={() => {
            setView("reviews");
            window.setTimeout(() => {
              document.getElementById("nf-leave-review")?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              });
            }, 100);
          }}
        />

        <div style={{ borderTop: "1px solid #E7DCC9", marginTop: 26, paddingTop: 18, textAlign: "center" }}>
          <button className="btn ghost" onClick={() => setView("policy")} style={{ padding: "8px 14px", fontSize: 12.5 }}>
            Shipping, delivery, bulk &amp; return policies
          </button>
        </div>

        {/* Beyond the Hive gives visitors a way to read and subscribe without shopping. */}
        <section aria-label="Beyond the Hive stories" style={{paddingTop:20,paddingBottom:20}}>
          <a href="/stories" style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:16,flexWrap:"wrap",padding:"20px 24px",background:"#FFF9EF",color:"#4A3313",border:"1px solid #E8D6B5",borderRadius:16,textDecoration:"none"}}>
            <span style={{display:"grid",gap:6}}>
              <span style={{fontSize:11,fontWeight:800,letterSpacing:1.2,textTransform:"uppercase",color:"#90641D"}}>From the hive, and beyond it</span>
              <span style={{fontFamily:"Georgia,serif",fontSize:"clamp(20px,3vw,28px)",lineHeight:1.2}}>Beyond the Hive: stories about bees and life</span>
              <span style={{fontSize:13,lineHeight:1.6}}>Come for the honey. Stay for the stories, and maybe a laugh or two. 🐝</span>
            </span>
            <span style={{fontSize:13,fontWeight:800,whiteSpace:"nowrap"}}>Explore the stories →</span>
          </a>
        </section>

        <footer style={{
          marginTop: 18,
          padding: "22px 16px",
          borderRadius: 16,
          background: "linear-gradient(145deg,#FFFDF6 0%,#FFF7DD 100%)",
          border: "1px solid #E8C96C",
          textAlign: "center",
          boxShadow: "0 7px 22px rgba(74,51,19,.07)",
        }}>
          <div className="eyebrow" style={{ marginBottom: 10 }}>Follow NectarFusions</div>
          <SocialLinks />
          <div style={{ fontSize: 12.5, lineHeight: 1.65, color: c.brown, marginTop: 13 }}>
            <a href={`tel:${CONTACT.phone.replace(/\D/g, "")}`}
              style={{ color: c.darkBrown, fontWeight: 700, textDecoration: "none" }}>
              {CONTACT.phone}
            </a>
            <span aria-hidden="true"> · </span>
            <a href={`mailto:${CONTACT.email}`}
              style={{ color: c.darkBrown, fontWeight: 700, textDecoration: "none" }}>
              {CONTACT.email}
            </a>
          </div>
        </footer>
        </>}
      </div>

      {continueHelp && (
        <div className="nf-continue-help" role="status" aria-live="polite">
          <div>
            {continueHelp ===
            "Select the size and additional flavors below." ? (
              <strong>{continueHelp}</strong>
            ) : (
              <>
                <strong>Need a hand?</strong>
                <span>{continueHelp}</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => setContinueHelp("")}
            aria-label="Dismiss help"
          >
            ×
          </button>
        </div>
      )}

      {reviewOpen && cart.length > 0 && (
        <div className="nf-final-review" role="dialog" aria-modal="true" aria-label="Review your order">
          <div className="nf-final-review-shell">
            <div className="nf-final-review-header">
              <div>
                <div className="nf-final-review-eyebrow">Your Order</div>
                <h2>Review everything one last time</h2>
                <p>Confirm your honey, fulfillment choice, and contact details before placing the order.</p>
              </div>
              <button
                type="button"
                className="nf-final-review-close"
                onClick={() => setReviewOpen(false)}
                aria-label="Close order review"
              >
                ×
              </button>
            </div>

            {err && <div className="err" style={{ marginBottom: 16 }}>{err}</div>}

            <div className="nf-final-review-grid">
              <section className="nf-final-review-card">
                <div className="nf-final-review-label">Honey selections</div>
                {(unresolvedTypeItems.length > 0 || unavailableTypeItems.length > 0) && (
                  <div className="nf-review-type-alert">
                    <strong>Choose a texture for each jar.</strong>
                    <span>
                      Regular and Spun availability can vary by flavor. If a button is disabled, that texture is
                      not currently available for the selected flavor and size.
                    </span>
                  </div>
                )}
                {typeNotice && (
                  <div className="nf-review-type-help" role="status">{typeNotice}</div>
                )}
                <div className="nf-final-review-items">
                  {cart.map((item, index) => item.pairRole === "cranberry" ? null : (
                    <div className="nf-final-review-item" key={giftCartVariantKey(item)+":"+(item.tinAssortment||"")+":"+(item.tinContainer||"")}>
                      <span className="nf-final-review-dot" style={{ background: item.hex }} />
                      <div className="nf-review-item-copy">
                        <strong>{item.pairRole ? "Raw + Cranberry Bear Bundle" : item.flavor}</strong>
                          <span>{item.pairRole ? "2 × 6 oz · $38.99" : sizeOf(item.size_id).label}{GIFT_SIZE_IDS.has(item.size_id) ? "" : ` · ${typeName(item.type)}`}</span>
                          {item.tinAssortment&&<small>{item.tinAssortment} · {item.tinContainer}</small>}
                          {validBearPresentation(item)&&<small>{bearPresentationLabel(item)}</small>}
                    {item.globeCard&&<small>{item.globeCard} card · Free Michigan shipping</small>}
                    {GIFT_SIZE_IDS.has(item.size_id) && item.giftWrap && (
                            <span className="nf-gift-cart-personalization">{item.boxed ? "Gift box + wooden dipper · $28.99 each" : "Gift packaged"}</span>
                          )}
                          {!GIFT_SIZE_IDS.has(item.size_id) && !TIN_SIZE_IDS.has(item.size_id) && !GLOBE_SIZE_IDS.has(item.size_id) && !BULK_SIZE_IDS.has(item.size_id) && (
                        <div className="nf-review-type-buttons">
                          {TYPES.map((typeOption) => {
                            const flavor = cat.flavors.find((f) => f.id === item.flavor_id);
                            const limit = inventoryLimit(item.flavor_id, item.size_id, typeOption.id);
                            const available =
                              flavorAvailableForType(flavor, item.size_id, typeOption.id) &&
                              (limit === null || limit >= item.qty);

                            return (
                              <button
                                key={typeOption.id}
                                type="button"
                                className={item.type === typeOption.id ? "selected" : ""}
                                disabled={!available}
                                aria-disabled={!available}
                                onClick={() => chooseCartItemType(index, typeOption.id)}
                              >
                                {typeOption.name}
                                {!available && <small>Unavailable</small>}
                              </button>
                            );
                          })}
                        </div>
                        )}
                      </div>
                      <div className="nf-final-review-quantity">
                        <button type="button" onClick={() => bump(index, -1)} aria-label={`Remove one ${item.flavor}`}>−</button>
                        <b>{item.qty}</b>
                        <button type="button" onClick={() => bump(index, 1)} aria-label={`Add another ${item.flavor}`}>+</button>
                      </div>
                    </div>
                  ))}
                </div>
                {price.saved > 0 && (
                  <div className="nf-final-review-savings">Bundle savings −{money(price.saved)}</div>
                )}
              </section>

              <section className="nf-final-review-card">
                <div className="nf-final-review-label">Fulfillment</div>
                <div className="nf-final-review-detail">
                  <strong>
                    {method === "market" ? "Market Pickup" : method === "delivery" ? "Local Delivery" : "Shipping"}
                  </strong>
                  {slot?.kind === "market" && (
                    <span>{slot.m.venue?.name || "Selected market"} · {fmt(parseDay(slot.m.day))}</span>
                  )}
                  {slot?.kind === "delivery" && (
                    <span>{fmt(slot.date)}{zone?.window_label ? ` · ${zone.window_label}` : ""}</span>
                  )}
                  {slot?.kind === "ship" && <span>Ships to the address below</span>}
                </div>

                <button
                  type="button"
                  className="nf-final-review-edit"
                  onClick={() => {
                    setReviewOpen(false);
                    scrollToOrderStep("order-method-section");
                  }}
                >
                  Edit fulfillment
                </button>
              </section>

              <section className="nf-final-review-card">
                <div className="nf-final-review-label">Your details</div>
                <div className="nf-final-review-detail">
                  <strong>{cust.name}</strong>
                  <span>{cust.phone}</span>
                  <span>{cust.email}</span>
                  {method !== "market" && (
                    <>
                      <span>{cust.address}</span>
                      <span>{cust.city}{zip ? `, MI ${zip}` : ""}</span>
                    </>
                  )}
                  {cust.notes && <span className="nf-final-review-notes">Note: {cust.notes}</span>}
                  {giftPackagingNotes && (
                    <span className="nf-final-review-notes" style={{ whiteSpace: "pre-line" }}>
                      {giftPackagingNotes}
                    </span>
                  )}
                  {bulkFlavorNotes && (
                    <span className="nf-final-review-notes" style={{ whiteSpace: "pre-line" }}>
                      {bulkFlavorNotes}
                    </span>
                  )}
                  {jarReturnNotes && (
                    <span className="nf-final-review-notes" style={{ whiteSpace: "pre-line" }}>
                      {jarReturnNotes}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  className="nf-final-review-edit"
                  onClick={() => {
                    setReviewOpen(false);
                    scrollToOrderStep("order-details-section");
                  }}
                >
                  Edit details
                </button>
              </section>

              <section className="nf-final-review-card nf-final-review-total-card">
                <div className="nf-final-review-label">Order total</div>
                <div className="nf-final-review-price-row">
                  <span>Merchandise subtotal</span>
                  <strong>{money(price.sub + price.saved)}</strong>
                </div>
                {price.saved > 0 && (
                  <div className="nf-final-review-price-row">
                    <span>Bundle discount</span>
                    <strong>−{money(price.saved)}</strong>
                  </div>
                )}
                {estimatedJarCredit > 0 && (
                  <div className="nf-final-review-price-row nf-jar-review-discount">
                    <span>Jar Return Reward · {returned6} promised</span>
                    <strong>−{money(estimatedJarCredit)}</strong>
                  </div>
                )}
                {method === "delivery" && (
                  <div className="nf-final-review-price-row">
                    <span>Delivery</span>
                    <strong>{fee > 0 ? money(fee) : "Free"}</strong>
                  </div>
                )}
                {method === "ship" && (
                  <div className="nf-final-review-price-row">
                    <span>Shipping</span>
                    <strong>{shipFee > 0 ? money(shipFee) : "Free"}</strong>
                  </div>
                )}
                <div className="nf-final-review-price-row">
                  <span>Online checkout service fee</span>
                  <strong>
                    {checkoutQuoteMatches
                      ? money(checkoutServiceFee)
                      : checkoutQuoteError
                        ? "Unavailable"
                        : "Calculating…"}
                  </strong>
                </div>
                <div className="nf-final-review-grand-total">
                  <span>Total due at Square</span>
                  <strong>
                    {checkoutQuoteMatches
                      ? money(checkoutTotal)
                      : "—"}
                  </strong>
                </div>
                <div style={{
                  marginTop: 9,
                  color: c.brown,
                  fontSize: 12.5,
                  lineHeight: 1.5,
                }}>
                  This is the total you&rsquo;ll see before entering payment details in Square.
                </div>
                {checkoutQuoteError && (
                  <div className="err" style={{ marginTop: 10 }}>
                    {checkoutQuoteError}
                    <button
                      type="button"
                      className="btn ghost"
                      style={{ marginTop: 8, padding: "8px 12px" }}
                      onClick={() =>
                        setCheckoutQuoteRefresh((value) => value + 1)
                      }
                    >
                      Try again
                    </button>
                  </div>
                )}
              </section>
            </div>

            <div className="nf-final-review-actions">
              <button
                type="button"
                className="nf-final-review-back"
                onClick={() => {
                  setReviewOpen(false);
                  setCheckoutOpen(true);
                }}
              >
                Back to edit
              </button>
              <button
                type="button"
                className="nf-final-review-place"
                disabled={busy || !canSubmitOrder}
                onClick={submit}
              >
                {busy
                  ? "Opening secure checkout…"
                  : checkoutQuoteMatches
                    ? `Continue to Square · ${money(checkoutTotal)}`
                    : "Calculating final total…"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ON-DEMAND CART — opens only when the customer clicks the cart */}
      {(cart.length > 0 || marketMode) && !typeInfo && cartOpen && !checkoutOpen && (
        <aside
          className={`nf-cart-tray open nf-cart-simple${marketMode?" nf-market-cart-dialog":""}`}
          aria-label="Your cart"
          role="dialog"
          aria-modal="true"
        >
          <div className="nf-cart-tray-inner">
            <div className="nf-cart-tray-actions nf-cart-simple-header">
              <div className="nf-cart-simple-title">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M3 4h2l2.1 10.1a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 1.9-1.4L21 7H6"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="10" cy="20" r="1.35" fill="currentColor" />
                  <circle cx="18" cy="20" r="1.35" fill="currentColor" />
                </svg>
                <div>
                  <span>Your cart</span>
                  <strong>
                    {marketMode?marketCartCount:cartCount} item{(marketMode?marketCartCount:cartCount) === 1 ? "" : "s"} in cart
                  </strong>
                </div>
              </div>

              <button
                type="button"
                className="nf-cart-tray-close"
                onClick={() => {
                  setCartOpen(false);
                  setCartSummaryCompact(false);
                }}
                aria-label="Close cart"
                title="Close cart"
              >
                ×
              </button>
            </div>

            <div className="nf-cart-items">
              {marketMode&&!cart.length&&<p style={{color:"white",textAlign:"center",padding:18}}>Your cart is empty.</p>}
              {cart.map((item, index) => item.pairRole === "cranberry" ? null : (
                <div
                  className="nf-cart-item"
                  key={giftCartVariantKey(item)+":"+(item.tinAssortment||"")+":"+(item.tinContainer||"")}
                >
                  <span
                    className="nf-cart-item-dot"
                    style={{ background: item.hex }}
                  />
                  <span className="nf-cart-item-name">
                    <strong>{item.pairRole ? "Raw + Cranberry Bear Bundle" : item.flavor}</strong>
                    <small>
                      {item.pairRole ? "2 × 6 oz · $38.99" : marketMode&&item.boxed?"6 oz Gift Set · $28.99":marketMode&&item.marketBearGift?"13 oz Gift Set · "+money(sizeOf(item.size_id).price):sizeOf(item.size_id).label}{GIFT_SIZE_IDS.has(item.size_id) || TIN_SIZE_IDS.has(item.size_id) || GLOBE_SIZE_IDS.has(item.size_id) ? "" : ` · ${typeName(item.type)}`}
                    </small>
                    {item.marketBundleLotCode?<small>Bundle lot {item.marketBundleLotCode}</small>:item.marketLotCode&&<small>Lot {item.marketLotCode}</small>}
                    {item.tinAssortment&&<small>{item.tinAssortment} · {item.tinContainer}</small>}
                    {validBearPresentation(item)&&<small>{bearPresentationLabel(item)}</small>}
                    {item.globeCard&&<small>{item.globeCard} card · Free Michigan shipping</small>}
                    {!marketMode && GIFT_SIZE_IDS.has(item.size_id) && item.giftWrap && (
                      <small className="nf-gift-cart-personalization">{item.boxed ? "Gift box + wooden dipper · $28.99 each" : "Gift packaged"}</small>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => bump(index, -1)}
                    aria-label={`Remove one ${item.flavor}`}
                  >
                    −
                  </button>
                  <span className="nf-cart-item-qty">{item.qty}</span>
                  <button
                    type="button"
                    onClick={() => bump(index, 1)}
                    disabled={busy}
                    aria-label={`Add another ${item.flavor}`}
                  >
                    +
                  </button>
                  {marketMode&&<button type="button" disabled={busy} aria-label={`Delete ${item.flavor} from cart`} title="Delete item" onClick={()=>setCart(lines=>item.pairRole?lines.filter(x=>!x.pairRole):lines.filter((_,j)=>j!==index))} style={{background:"transparent",color:"white",border:"1px solid #fff8",borderRadius:6,minWidth:30}}>×</button>}
                </div>
              ))}
            </div>

            <div className="nf-cart-summary">
              {marketMode && cart.length>0 && <MarketBundle compact bundle={B} size={cat.sizes.find(size=>size.id===B.size)} jars={price.jars} saved={price.saved} onBrowse={()=>{marketHome();browseMarketBundle();}}/>}
              <div className="nf-cart-totals">
                <div className="nf-cart-totals-row">
                  <span>Merchandise subtotal</span>
                  <strong>{money(price.sub + price.saved)}</strong>
                </div>

                {price.saved > 0 && (
                  <div className="nf-cart-totals-row nf-cart-discount-row">
                    <span>Bundle discount</span>
                    <strong>−{money(price.saved)}</strong>
                  </div>
                )}

                {method === "ship" && (
                  <div className="nf-cart-totals-row">
                    <span>Shipping</span>
                    <strong>{shipFee > 0 ? money(shipFee) : "Free"}</strong>
                  </div>
                )}
                <div className="nf-cart-totals-row">
                  <span>Online checkout service fee</span>
                  <strong>
                    {checkoutQuoteMatches
                      ? money(checkoutServiceFee)
                      : checkoutQuoteError
                        ? "Unavailable"
                        : "Calculating…"}
                  </strong>
                </div>

                <div className="nf-cart-grand-total">
                  <span>Current total</span>
                  <strong>
                    {checkoutQuoteMatches
                      ? money(checkoutTotal)
                      : "—"}
                  </strong>
                </div>

                <div style={{
                  marginTop: 2,
                  color: "rgba(255,255,255,.86)",
                  fontSize: 12,
                  lineHeight: 1.45,
                }}>
                  {marketMode?"Take your honey with you at the market. Pay securely through Square.":"Fulfillment is added before final review. You’ll see the exact total before Square."}
                </div>
              </div>

              {marketMode&&err&&<div role="alert" className="err" style={{margin:"8px 0"}}>{err}</div>}
              <button className="btn" type="button" disabled={busy} onClick={marketMode ? marketHome : () => {setCartOpen(false); setCheckoutOpen(false);}} style={{minHeight:46,width:"100%",background:"white",color:"#30230C"}}>Add more items</button>
              <button
                className="btn solid nf-guided-order-button"
                disabled={busy || (marketMode && (!cart.length || !checkoutQuoteReady || marketStatus==="loading"))}
                onClick={startCheckout}
              >
                {marketMode?(busy?"Opening Square…":checkoutQuoteReady?`Pay with Square · ${money(checkoutTotal)}`:"Calculating total…"):"Continue"}
              </button>
            </div>
          </div>
        </aside>
      )}

    </div>
  );
}

/* ============================================================
   FIND NECTARFUSIONS
   ============================================================ */
function FindNectarFusions({ Header, onBack, marketDates = [] }) {
  const [zip, setZip] = useState("");
  const [searched, setSearched] = useState(false);
  const [locations, setLocations] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const search = async () => {
    if (zip.length !== 5) return;
    setBusy(true);
    setErr(null);

    try {
      setLocations(await api.findRetailLocations(zip));
      setSearched(true);
    } catch (e) {
      setErr(e.message);
    }

    setBusy(false);
  };

  const directionsUrl = (location) => {
    const address = [
      location.address_line_1,
      location.address_line_2,
      location.city,
      location.state,
      location.zip,
    ].filter(Boolean).join(", ");

    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  };

  return (
    <div className="nf"><style>{CSS}</style>
      <Header eyebrow="Shop local" title="FIND NECTARFUSIONS"
        right={<button className="btn ghost nf-back-to-shop" onClick={onBack}>Back to shop</button>} />

      <div className="nf-wrap nf-help-page">
        <div className="nf-help-hero nf-help-reveal">
          <div className="display" style={{ fontSize: 31, color: c.darkBrown }}>
            FIND HONEY NEAR YOU
          </div>
          <p style={{ margin: "8px 0 16px", fontSize: 14.5, lineHeight: 1.65, color: c.brown }}>
            Enter your ZIP code to find shops carrying NectarFusions.
          </p>

          <div style={{ display: "flex", gap: 8 }}>
            <input
              value={zip}
              maxLength={5}
              inputMode="numeric"
              placeholder="ZIP code"
              aria-label="ZIP code"
              onChange={(e) => {
                setZip(e.target.value.replace(/\D/g, ""));
                setSearched(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && zip.length === 5) search();
              }}
            />
            <button className="btn solid" disabled={zip.length !== 5 || busy}
              style={{ padding: "0 20px", flexShrink: 0 }}
              onClick={search}>
              {busy ? "Searching…" : "Search"}
            </button>
          </div>
        </div>

        {err && <div className="err" style={{ marginTop: 14 }}>{err}</div>}

        {searched && locations.length === 0 && (
          <div className="card" style={{ padding: 24, marginTop: 16, textAlign: "center" }}>
            <div className="display" style={{ fontSize: 28, color: c.darkBrown }}>BUMMER!</div>
            <p style={{ fontSize: 14.5, lineHeight: 1.65, color: c.brown, margin: "8px 0 0" }}>
              No stores near you yet! We&rsquo;re growing our retail family.
              You can still order directly from us online.
            </p>
            <button className="btn solid" style={{ padding: "11px 18px", marginTop: 14 }}
              onClick={onBack}>
              Shop online
            </button>
          </div>
        )}

        {locations.length > 0 && (
          <div style={{ marginTop: 18 }}>
            <div className="eyebrow" style={{ marginBottom: 10 }}>
              {locations.length} location{locations.length === 1 ? "" : "s"} near {zip}
            </div>

            {locations.map((location) => (
              <div key={location.id} className="card"
                style={{ padding: 17, marginBottom: 10, borderColor: "#DDBB73" }}>
                <div className="display" style={{ fontSize: 27, color: c.darkBrown }}>
                  {location.name}
                </div>

                <div style={{ fontSize: 14, lineHeight: 1.65, color: c.brown, marginTop: 7 }}>
                  <div>{location.address_line_1}</div>
                  {location.address_line_2 && <div>{location.address_line_2}</div>}
                  <div>{location.city}, {location.state} {location.zip}</div>
                </div>

                {(location.phone || location.email) && (
                  <div style={{ fontSize: 13, lineHeight: 1.6, color: c.tan, marginTop: 7 }}>
                    {location.phone && <div>{location.phone}</div>}
                    {location.email && <div>{location.email}</div>}
                  </div>
                )}

                {location.notes && (
                  <div style={{ fontSize: 13, lineHeight: 1.55, marginTop: 8 }}>
                    {location.notes}
                  </div>
                )}

                <div style={{ display: "flex", gap: 8, marginTop: 13, flexWrap: "wrap" }}>
                  <a className="btn solid"
                    href={directionsUrl(location)}
                    target="_blank"
                    rel="noreferrer"
                    style={{ padding: "10px 14px", fontSize: 12.5, textDecoration: "none" }}>
                    Directions
                  </a>

                  {location.website && (
                    <a className="btn"
                      href={location.website.startsWith("http") ? location.website : `https://${location.website}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{ padding: "10px 14px", fontSize: 12.5, textDecoration: "none" }}>
                      Visit website
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <section className="nf-find-markets nf-find-reveal">
          <div className="nf-modern-kicker">See us in person</div>
          <h2>Upcoming Markets</h2>

          {marketDates.length === 0 ? (
            <div className="nf-find-empty">
              No upcoming markets are posted yet. Check back soon or contact us for the next date.
            </div>
          ) : (
            <div className="nf-find-market-list">
              {marketDates.map((market) => (
                <article key={market.id} className="nf-find-market-card">
                  <div>
                    <strong>{market.venue?.name}</strong>
                    <span>
                      {market.venue?.where_at}
                      {market.venue?.hours ? ` · ${market.venue.hours}` : ""}
                    </span>
                  </div>
                  <time>{fmt(parseDay(market.day))}</time>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="nf-find-contact nf-find-reveal">
          <div className="nf-modern-kicker">Questions or wholesale inquiries</div>
          <h2>Contact NectarFusions</h2>
          <div className="nf-find-contact-grid">
            <a href={`tel:${CONTACT.phone.replace(/\D/g, "")}`}>
              <span>Phone</span>
              <strong>{CONTACT.phone}</strong>
            </a>
            <a href={`mailto:${CONTACT.email}`}>
              <span>Email</span>
              <strong>{CONTACT.email}</strong>
            </a>
          </div>
        </section>

      </div>
    </div>
  );
}

/* ============================================================
   PRIVATE HONEY CLUB ACCOUNT
   ============================================================ */
function HoneyClubAccount({ Header, token, onBack }) {
  const [membership, setMembership] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [requestState, setRequestState] = useState("");
  const [requestError, setRequestError] = useState("");

  useEffect(() => {
    let active = true;

    const load = async () => {
      setLoading(true);
      setLoadError("");

      try {
        const result = await api.getCustomerSubscription(token);

        if (active) {
          setMembership(result);
        }
      } catch (error) {
        if (active) {
          setLoadError(
            error.message ||
            "This Honey Club link could not be opened."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      active = false;
    };
  }, [token]);

  const statusLabel = (status) => {
    const labels = {
      active: "Active",
      pending: "Payment setup pending",
      past_due: "Payment issue",
      cancelled: "Cancelled",
    };

    return labels[status] || "Membership";
  };

  const cadenceLabel = (cadence) =>
    cadence === "2mo"
      ? "Every 2 months"
      : cadence === "1mo"
        ? "Monthly"
        : cadence || "Membership schedule";

  const methodLabel = (method) => {
    const labels = {
      delivery: "Local delivery",
      market: "Market pickup",
      ship: "Shipping",
    };

    return labels[method] || method || "Fulfillment";
  };

  const requestCancellation = async () => {
    if (
      !confirm(
        "Send a cancellation request for this Honey Club membership?\n\n" +
        "This will notify NectarFusions. It will not immediately cancel " +
        "Square billing."
      )
    ) {
      return;
    }

    setRequestState("sending");
    setRequestError("");

    try {
      const result =
        await api.requestSubscriptionCancellation(token);

      setMembership((current) => ({
        ...current,
        cancellationRequested: true,
        cancellationRequestStatus:
          result.requestStatus || "new",
      }));

      setRequestState(
        result.alreadyRequested ? "already" : "sent"
      );
    } catch (error) {
      setRequestState("");
      setRequestError(
        error.message ||
        "Your cancellation request could not be sent."
      );
    }
  };

  if (loading) {
    return (
      <div className="nf">
        <style>{CSS}</style>

        <Header
          eyebrow="The Honey Club"
          title="MEMBER DETAILS"
          right={
            <button className="btn ghost" onClick={onBack}>
              Back to shop
            </button>
          }
        />

        <div
          className="nf-wrap"
          style={{ paddingTop: 35, textAlign: "center" }}
        >
          <div className="card" style={{ padding: 28 }}>
            <Logo size={62} />

            <div
              className="display"
              style={{
                fontSize: 29,
                color: c.darkBrown,
                marginTop: 12,
              }}
            >
              OPENING YOUR MEMBERSHIP
            </div>

            <p
              style={{
                color: c.brown,
                fontSize: 16,
                lineHeight: 1.6,
                marginBottom: 0,
              }}
            >
              Loading your private Honey Club details…
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !membership) {
    return (
      <div className="nf">
        <style>{CSS}</style>

        <Header
          eyebrow="The Honey Club"
          title="MEMBER DETAILS"
          right={
            <button className="btn ghost" onClick={onBack}>
              Back to shop
            </button>
          }
        />

        <div className="nf-wrap" style={{ paddingTop: 30 }}>
          <div
            className="card"
            style={{
              padding: 22,
              borderColor: c.red,
              textAlign: "center",
            }}
          >
            <div className="err">
              {loadError ||
                "This Honey Club link could not be opened."}
            </div>

            <p
              style={{
                color: c.brown,
                fontSize: 16,
                lineHeight: 1.6,
                marginBottom: 0,
              }}
            >
              Check the private link from your confirmation
              email or contact NectarFusions for help.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const cancelled = membership.status === "cancelled";
  const cancellationRequested =
    membership.cancellationRequested;

  return (
    <div className="nf">
      <style>{CSS}</style>

      <Header
        eyebrow="The Honey Club"
        title="MY MEMBERSHIP"
        right={
          <button className="btn ghost" onClick={onBack}>
            Back to shop
          </button>
        }
      />

      <div className="nf-wrap" style={{ paddingTop: 26 }}>
        <section
          className="card"
          style={{
            padding: 22,
            borderColor: cancellationRequested
              ? c.red
              : cancelled
                ? c.tan
                : c.gold,
            background: cancellationRequested
              ? "#FFF8F8"
              : "#FFFBF0",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div>
              <div className="eyebrow">
                Honey Club membership
              </div>

              <div
                className="num"
                style={{
                  fontSize: 46,
                  color: c.darkBrown,
                  marginTop: 3,
                }}
              >
                #{membership.subNo}
              </div>
            </div>

            <span
              className="tag"
              style={{
                background: cancelled
                  ? c.tan
                  : membership.status === "past_due"
                    ? c.red
                    : membership.status === "pending"
                      ? c.orange
                      : "#6E8C58",
              }}
            >
              {statusLabel(membership.status)}
            </span>
          </div>

          <div
            style={{
              marginTop: 12,
              fontSize: 17,
              fontWeight: 750,
              color: c.darkBrown,
            }}
          >
            {membership.planName}
          </div>

          <div
            style={{
              fontSize: 16,
              lineHeight: 1.7,
              color: c.brown,
              marginTop: 5,
            }}
          >
            {cadenceLabel(membership.cadence)}
            {" · "}
            {methodLabel(membership.method)}
            {membership.price > 0 &&
              ` · ${money(membership.price)} per box`}
            {membership.boxesSent > 0 &&
              ` · ${membership.boxesSent} ${
                membership.boxesSent === 1
                  ? "box"
                  : "boxes"
              } sent`}
          </div>

          {membership.pausedUntil && (
            <div
              style={{
                marginTop: 12,
                padding: 11,
                borderRadius: 10,
                background: "#F3FAFE",
                color: "#315E78",
                fontSize: 16,
                lineHeight: 1.55,
              }}
            >
              Your next box is currently skipped. Square is
              scheduled to resume the membership after{" "}
              <strong>{membership.pausedUntil}</strong>.
            </div>
          )}
        </section>

        {cancellationRequested && !cancelled && (
          <section
            className="card"
            style={{
              marginTop: 14,
              padding: 18,
              borderColor: c.red,
              background: "#FFF1F1",
            }}
          >
            <div
              className="display"
              style={{ fontSize: 27, color: c.red }}
            >
              CANCELLATION REQUESTED
            </div>

            <p
              style={{
                margin: "7px 0 0",
                color: c.brown,
                fontSize: 16,
                lineHeight: 1.6,
              }}
            >
              We received your cancellation request. We’ll email
              you as soon as your membership has been cancelled.
            </p>
          </section>
        )}

        {cancelled && (
          <section
            className="card"
            style={{
              marginTop: 14,
              padding: 18,
              borderColor: c.tan,
              background: "#FBF7F1",
              textAlign: "center",
            }}
          >
            <div
              className="display"
              style={{ fontSize: 27, color: c.darkBrown }}
            >
              MEMBERSHIP CANCELLED
            </div>

            <p
              style={{
                margin: "7px 0 0",
                color: c.brown,
                fontSize: 16,
                lineHeight: 1.6,
              }}
            >
              This Honey Club membership is no longer active.
            </p>
          </section>
        )}

        {!cancelled && !cancellationRequested && (
          <section
            className="card"
            style={{
              marginTop: 14,
              padding: 18,
              borderColor: "#E2D6C4",
            }}
          >
            <div className="eyebrow">
              Membership assistance
            </div>

            <div
              className="display"
              style={{
                fontSize: 28,
                color: c.darkBrown,
                marginTop: 5,
              }}
            >
              NEED TO CANCEL?
            </div>

            <p
              style={{
                color: c.brown,
                fontSize: 16,
                lineHeight: 1.65,
                margin: "8px 0 13px",
              }}
            >
              Send a cancellation request directly to
              NectarFusions. We will review it before changing
              your Square billing.
            </p>

            {requestError && (
              <div className="err" style={{ marginBottom: 10 }}>
                {requestError}
              </div>
            )}

            <button
              type="button"
              className="btn danger"
              style={{
                width: "100%",
                padding: 14,
                fontSize: 16,
              }}
              disabled={
                cancellationRequested ||
                requestState === "sending"
              }
              onClick={requestCancellation}
            >
              {requestState === "sending"
                ? "Sending request…"
                : cancellationRequested
                  ? "Cancellation requested ✓"
                  : "Request Cancellation"}
            </button>

            {requestState === "sent" && (
              <div
                role="status"
                style={{
                  marginTop: 10,
                  color: "#4F6B3C",
                  fontSize: 16,
                  fontWeight: 750,
                  textAlign: "center",
                }}
              >
                Your request was sent successfully.
              </div>
            )}

            {requestState === "already" && (
              <div
                role="status"
                style={{
                  marginTop: 10,
                  color: c.brown,
                  fontSize: 16,
                  fontWeight: 700,
                  textAlign: "center",
                }}
              >
                NectarFusions already has an open cancellation
                request for this membership.
              </div>
            )}

            <div
              style={{
                marginTop: 10,
                color: c.tan,
                fontSize: 16,
                lineHeight: 1.55,
                textAlign: "center",
              }}
            >
              This button sends a request. It does not
              immediately cancel the membership or stop Square
              billing.
            </div>
          </section>
        )}

        <button
          className="btn ghost"
          style={{
            width: "100%",
            padding: 14,
            marginTop: 12,
            marginBottom: 35,
          }}
          onClick={onBack}
        >
          Back to the shop
        </button>
      </div>
    </div>
  );
}

/* ============================================================
   SPECIAL EVENT REQUEST
   ============================================================ */
function SpecialEventRequest({
  Header,
  onBack,
  flavorOptions = [],
  deliveryZones = [],
}) {
  return (
    <SpecialEventOrderPage
      Header={Header}
      onBack={onBack}
      styles={CSS}
      flavorOptions={flavorOptions}
      deliveryZones={deliveryZones}
    />
  );
}

/* ============================================================
   ORDER HELP
   ============================================================ */
function OrderHelp({ Header, onBack, onOrderFound, initialOrderNo}) {
  const options = [
    {
      id: "skip_next_box",
      label: "Skip my next box",
      note: "Send us the request and we’ll confirm the skipped Honey Club box.",
      accountKind: "subscription",
    },
    {
      id: "continue_with_cancellation",
      label: "Continue with cancellation",
      note: "Tell us which Honey Club membership you want cancelled.",
      accountKind: "subscription",
    },
    {
      id: "special_request",
      label: "Special request",
      note: "Changes, gifting, delivery details, custom needs, or anything unusual.",
      accountKind: "general",
    },
    {
      id: "other",
      label: "Other",
      note: "Tell us what you need and we’ll point you in the right direction.",
      accountKind: "general",
    },
  ];

  const [requestKind, setRequestKind] = useState("");
  const [accountKind, setAccountKind] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    details: "",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [done, setDone] = useState(false);
  const [website, setWebsite] = useState("");
  const [formStartedAt] = useState(() => Date.now());
  const helpFormRef = useRef(null);
  const [lookup, setLookup] = useState({ orderNo: String(initialOrderNo || ""), email: "" });
  useEffect(() => {
    if (!initialOrderNo) return;
    setLookup((current) => ({ ...current, orderNo: String(initialOrderNo) }));
  }, [initialOrderNo]);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const findMyOrder = async () => {
    if (lookupBusy) return;

    const orderNo = lookup.orderNo.replace(/^#/, "").trim();
    const email = lookup.email.trim();

    if (!orderNo && !email) {
      setLookupError("Enter your order number and the email address used at checkout.");
      return;
    }

    if (!orderNo) {
      setLookupError("Enter your order number.");
      return;
    }

    if (!/^\d{3,12}$/.test(orderNo)) {
      setLookupError("Enter the numbers from your order confirmation, such as 7856.");
      return;
    }

    if (!email) {
      setLookupError("Enter the email address used at checkout.");
      return;
    }

    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setLookupError("Enter a complete email address, such as name@example.com.");
      return;
    }

    setLookupBusy(true);
    setLookupError("");

    try {
      await onOrderFound(orderNo, email);
    } catch (e) {
      setLookupError(
        "We couldn’t find an order matching that number and email. Check both entries and try again."
      );
    } finally {
      setLookupBusy(false);
    }
  };

  const selectOption = (option) => {
    setRequestKind(option.id);
    setAccountKind("");
    setErr(null);
    window.setTimeout(() => {
      helpFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  };

  const chosen = options.find((option) => option.id === requestKind);
  const detailsRequired = ["special_request", "other"].includes(requestKind);
  const canSubmit =
    requestKind &&
    accountKind &&
    form.name.trim() &&
    form.email.trim() &&
    (!detailsRequired || form.details.trim()) &&
    !busy;

  const submit = async () => {
    if (!canSubmit) return;

    setBusy(true);
    setErr(null);

    try {
      await api.submitCustomerRequest({
        requestKind,
        accountKind,
        accountNumber: accountNumber.trim(),
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        details: form.details.trim(),
        website,
        formStartedAt,
      });
      setDone(true);
    } catch (e) {
      setErr(e.message);
    }

    setBusy(false);
  };

  if (done) {
    return (
      <div className="nf"><style>{CSS}</style>
        <Header eyebrow="Customer care" title="REQUEST RECEIVED"
          right={<button className="btn ghost nf-back-to-shop" onClick={onBack}>Back to shop</button>} />

        <div className="nf-wrap" style={{ paddingTop: 30 }}>
          <div className="card"
            style={{ padding: 24, textAlign: "center", borderColor: c.gold, background: "#FFFBF0" }}>
            <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}>
              <Logo size={64} />
            </div>
            <div className="display" style={{ fontSize: 34, color: c.darkBrown }}>
              WE’VE GOT IT
            </div>
            <p style={{ fontSize: 14.5, lineHeight: 1.7, color: c.brown, margin: "10px 0 0" }}>
              Your request was sent to NectarFusions. We’ll review it and contact you using the information provided.
            </p>
          </div>

          <button className="btn ghost"
            style={{ width: "100%", padding: 14, marginTop: 12 }}
            onClick={() => {
              setDone(false);
              setRequestKind("");
              setAccountKind("");
              setAccountNumber("");
              setWebsite("");
              setForm({ name: "", email: "", phone: "", details: "" });
            }}>
            Submit another request
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="nf"><style>{CSS}</style>
      <Header eyebrow="Customer care" title="ORDER HELP | FAQ"
        right={<button className="btn ghost nf-back-to-shop" onClick={onBack}>Back to shop</button>} />

      <div className="nf-wrap" style={{ paddingTop: 26 }}>
        <section className="card" style={{ padding: 20, marginBottom: 16, background: "#F3FAFE", borderColor: "#9FD5F2" }}>
          <div className="nf-modern-kicker">Returning to an order?</div>
          <div className="display" style={{ fontSize: 31, color: "#174A68", marginTop: 7 }}>FIND MY ORDER</div>
          <p style={{ margin: "8px 0 14px", fontSize: 14, lineHeight: 1.65, color: "#526B7B" }}>
            Enter the order number and email address used at checkout to reopen your private blue confirmation page. Order details stay private until both match.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,.75fr) minmax(0,1.25fr)", gap: 9 }}>
            <input aria-label="Order number" placeholder="Order number" value={lookup.orderNo}
              inputMode="numeric"
              onChange={(e) => {
                setLookup((x) => ({ ...x, orderNo: e.target.value }));
                if (lookupError) setLookupError("");
              }}
              onKeyDown={(e) => { if (e.key === "Enter") findMyOrder(); }} />
            <input aria-label="Order email" type="email" placeholder="Email used for the order" value={lookup.email}
              onChange={(e) => {
                setLookup((x) => ({ ...x, email: e.target.value }));
                if (lookupError) setLookupError("");
              }}
              onKeyDown={(e) => { if (e.key === "Enter") findMyOrder(); }} />
          </div>
          {lookupError && <div className="err" style={{ marginTop: 10 }}>{lookupError}</div>}
          <button className="btn solid" style={{ width: "100%", padding: 13, marginTop: 10 }}
            disabled={lookupBusy} onClick={findMyOrder}>
            {lookupBusy ? "Finding your order…" : "View My Confirmation"}
          </button>
        </section>
        <div className="card" style={{ padding: 20, background: "#FFFBF0", borderColor: c.gold }}>
          <div className="display" style={{ fontSize: 31, color: c.darkBrown }}>
            HOW CAN WE HELP?
          </div>
          <p style={{ margin: "8px 0 0", fontSize: 14.5, lineHeight: 1.65, color: c.brown }}>
            Choose the request that best matches what you need. This sends it directly to the NectarFusions Admin inbox.
          </p>
        </div>

        <div className="nf-help-options">
          {options.map((option) => (
            <button key={option.id}
              className={`nf-help-option ${requestKind === option.id ? "selected" : ""}`}
              onClick={() => selectOption(option)}>
              <div style={{ fontSize: 14.5, fontWeight: 750 }}>{option.label}</div>
              <div style={{ fontSize: 12.5, lineHeight: 1.5, color: c.brown, marginTop: 3 }}>
                {option.note}
              </div>
            </button>
          ))}
        </div>

        {chosen && (
          <div ref={helpFormRef} className="nf-help-form nf-help-reveal" style={{ scrollMarginTop: 105 }}>
            <div className="nf-modern-kicker">Your information</div>
            <h2>Tell Us What You Need</h2>

            <div style={{ display: "grid", gap: 9 }}>
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  left: "-10000px",
                  width: 1,
                  height: 1,
                  overflow: "hidden",
                }}
              >
                <label>
                  Website
                  <input
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </label>
              </div>

              <Field
                value={form.name}
                placeholder="Name"
                onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))}
              />
              <Field
                value={form.email}
                type="email"
                placeholder="Email"
                onChange={(e) => setForm((current) => ({ ...current, email: e.target.value }))}
              />
              <Field
                value={form.phone}
                type="tel"
                required={false}
                placeholder="Phone (optional)"
                onChange={(e) => setForm((current) => ({ ...current, phone: e.target.value }))}
              />

              <div>
                <div className="eyebrow" style={{ marginBottom: 7 }}>This is about</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 7 }}>
                  {[
                    ["subscription", "Honey Club"],
                    ["order", "Order"],
                    ["general", "General"],
                  ].map(([id, label]) => (
                    <button key={id}
                      className={`btn ${accountKind === id ? "on" : ""}`}
                      style={{ padding: "10px 6px", fontSize: 11.5 }}
                      onClick={() => setAccountKind(id)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {accountKind && accountKind !== "general" && (
                <Field
                  value={accountNumber}
                  required={false}
                  placeholder={accountKind === "subscription"
                    ? "Honey Club membership number (optional)"
                    : "Order number (optional)"}
                  onChange={(e) => setAccountNumber(e.target.value)}
                />
              )}

              <Field
                value={form.details}
                rows={4}
                required={detailsRequired}
                placeholder={
                  requestKind === "skip_next_box"
                    ? "Anything we should know? (optional)"
                    : requestKind === "continue_with_cancellation"
                      ? "Anything we should know about the cancellation? (optional)"
                      : "Please tell us what you need"
                }
                onChange={(e) => setForm((current) => ({ ...current, details: e.target.value }))}
              />
            </div>

            {err && <div className="err" style={{ marginTop: 12 }}>{err}</div>}

            <button className="btn solid"
              style={{ width: "100%", padding: 14, marginTop: 12 }}
              disabled={!canSubmit}
              onClick={submit}>
              {busy ? "Sending…" : "Send request"}
            </button>

            <div style={{ fontSize: 11.5, lineHeight: 1.55, color: c.tan, textAlign: "center", marginTop: 9 }}>
              This form does not immediately change or cancel an order or subscription. NectarFusions will review the request.
            </div>
          </div>
        )}

        <section className="nf-help-faq nf-help-reveal">
          <div className="nf-modern-kicker">Quick answers</div>
          <h2>Frequently Asked Questions</h2>

          <div className="nf-help-faq-list">
            {[
              [
                "Can I change or cancel an order?",
                "Use the order link in your confirmation email during the cancellation window. After that, submit an Order Help request and we’ll review what is still possible.",
              ],
              [
                "How does market pickup work?",
                "Choose Market Pickup during checkout, select an available market date, and bring your order number when you arrive.",
              ],
              [
                "Can I request specific Honey Club flavors?",
                "Yes. Choose I Have Requests during signup, select your flavor preferences, and add favorites or flavors to avoid. Requests depend on seasonal availability.",
              ],
              [
                "Can I skip a Honey Club box?",
                "Yes. Choose Skip My Next Box above and send the request. We’ll confirm the change before the next box is prepared.",
              ],
              [
                "Do you ship outside Michigan?",
                "Current shipping and delivery availability is shown during checkout. Enter your order details to see the options available for your location.",
              ],
              [
                "Are NectarFusions honeys made with artificial flavors or syrups?",
                "No. Our infusions use real fruits, herbs, spices, peppers, coffee, and vanilla—never artificial flavors or syrups.",
              ],
              [
                "What is the difference between Regular and Spun honey?",
                "Regular honey is pourable and drizzly. Spun honey is the same honey crystallized on purpose into a smooth, thick, spreadable texture.",
              ],
              [
                "What if my raw honey crystallizes?",
                "Crystallization is natural. Set the sealed jar in warm water until it loosens back up. Avoid very hot water if you want to preserve the character of raw honey.",
              ],
              [
                "Where can I share recipes or get ideas for using my honey?",
                "Join the NectarFusions Honey Hive Facebook group for recipes, pairings, drinks, marinades, baking ideas, and ways other honey lovers are using their jars.",
              ],
            ].map(([question, answer]) => (
              <details key={question} className="nf-help-faq-item">
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="nf-honey-hive nf-help-reveal" style={{ marginTop: 20 }}>
          <div className="nf-modern-kicker">Recipes, pairings & honey ideas</div>
          <h2 style={{ margin: "7px 0 10px", fontFamily: "'Bebas Neue',Impact,sans-serif", fontSize: 42 }}>
            JOIN THE HONEY HIVE
          </h2>
          <p style={{ margin: "0 0 14px", color: c.brown, fontSize: 16, lineHeight: 1.7 }}>
            Share recipes and discover new ways to use your NectarFusions honey with our Facebook community.
          </p>
          <a
            className="btn solid"
            href={HONEY_HIVE_URL}
            target="_blank"
            rel="noreferrer"
            style={{ display: "inline-flex", padding: "11px 16px", textDecoration: "none" }}
          >
            Visit the Honey Hive
          </a>
        </section>

        <section className="nf-help-contact nf-help-reveal">
          <div className="nf-modern-kicker">Contact NectarFusions directly</div>
          <h2>We&rsquo;re Here to Help</h2>
          <p>For quick questions, order concerns, market pickup help, or wholesale inquiries, contact us directly.</p>
          <div className="nf-help-contact-grid">
            <a href={`tel:${CONTACT.phone.replace(/\D/g, "")}`}>
              <span>Phone</span>
              <strong>{CONTACT.phone}</strong>
            </a>
            <a href={`mailto:${CONTACT.email}`} target="_blank" rel="noreferrer">
              <span>Email</span>
              <strong>{CONTACT.email}</strong>
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ============================================================
   LOGIN
   ============================================================ */
function Login({ onDone, onBack, Header }) {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setBusy(true); setErr(null);
    try {
      await api.signIn(email, pw);
      if (!(await api.amAdmin())) { await api.signOut(); throw new Error("That account isn't an admin."); }
      onDone();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div className="nf"><style>{CSS}</style>
      <Header title="STAFF" right={<button className="btn ghost" onClick={onBack} style={{ padding: "6px 12px", fontSize: 12 }}>Back</button>} />
      <div className="nf-wrap" style={{ paddingTop: 40, maxWidth: 380 }}>
        {err && <div className="err" style={{ marginBottom: 14 }}>{err}</div>}
        <div style={{ display: "grid", gap: 10 }}>
          <Field placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <div className="field">
            <input className={pw ? "done" : "needs"} type="password" placeholder="Password"
              value={pw} onChange={(e) => setPw(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && email && pw) go(); }} />
          </div>
        </div>
        <button className="btn solid" style={{ width: "100%", padding: 14, marginTop: 12 }}
          disabled={!email || !pw || busy} onClick={go}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </div>
    </div>
  );
}

/* ============================================================
   ADMIN
   ============================================================ */
/* Five simple line icons for the Back Room's top-level navigation. */
function BackRoomNavIcon({ id }) {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true" focusable="false">
      {id === "orders" && <>
        <rect x="4" y="5" width="16" height="17" rx="2" />
        <path d="M9 5.5V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5" />
        <path d="M8 11h2m-2 5h2m3-5h3m-3 5h3" />
      </>}
      {id === "markets" && <>
        <path d="M3 10 5 3h14l2 7v2a3 3 0 0 1-5 2 3 3 0 0 1-4 0 3 3 0 0 1-4 0 3 3 0 0 1-5-2v-2Z" />
        <path d="M5 15v6h14v-6M9 21v-5h6v5" />
      </>}
      {id === "inventory" && <>
        <path d="m12 3 9 5-9 5-9-5 9-5Z" />
        <path d="M3 8v9l9 5 9-5V8M12 13v9M7.5 5.5l9 5" />
      </>}
      {id === "partners" && <>
        {/* nf-partners-bee-icon-v6 */}
        <path d="M11 10C7 3 3 5 4 8c1 3 4 4 7 4M13 10c4-7 8-5 7-2-1 3-4 4-7 4" />
        <ellipse cx="12" cy="15.5" rx="5" ry="5.5" />
        <path d="M7.5 14h9M8.1 17.3h7.8M10.4 10 9 7.7M13.6 10 15 7.7M12 21v1" />
      </>}
      {id === "website" && <>
        <rect x="2.5" y="4" width="19" height="14" rx="2" />
        <path d="M8 21h8m-4-3v3" />
        <path d="m9 9-3 2.5L9 14m6-5 3 2.5-3 2.5" />
      </>}
    </svg>
  );
}

function Admin({ cat, reload, Header, onExit, onSignOut }) {
  // This is read-only while running Vite locally or when explicitly requested.
  // The deployed release must preserve CURRENT-MAIN standard-order status actions;
  // recovered Honey Club queue buttons only navigate to the existing review UI.
  const fulfillmentPreviewReadOnly = import.meta.env.DEV ||
    import.meta.env.VITE_READ_ONLY_PREVIEW === "true";
  const [orders, setOrders] = useState([]);
  const [subs, setSubs] = useState([]);
  const [dates, setDates] = useState([]);
  const [retailLocations, setRetailLocations] = useState([]);
  const [customerRequests, setCustomerRequests] = useState([]);
  const [partnerProgramApplications, setPartnerProgramApplications] = useState([]);
  const [requestView, setRequestView] = useState("open");
  const [adminTab, setAdminTab] = useState("fulfillment");
  // nf-fulfillment-summary-drilldowns-v8: selected queue metric, never a write action.
  const [fulfillmentFocus, setFulfillmentFocus] = useState(null);
  const [q, setQ] = useState("");
  const [orderView, setOrderView] = useState("active");
  const [subView, setSubView] = useState("active");
  const [openFlavor, setOpenFlavor] = useState(null);
  const [topPickDrafts, setTopPickDrafts] = useState([]);
  const [topPickSaveState, setTopPickSaveState] = useState("");
  const [topPickUploading, setTopPickUploading] = useState(null);
  const [heroImageDraft, setHeroImageDraft] = useState(
    cat?.homepageHeroImage || ""
  );
  const [heroImageSaveState, setHeroImageSaveState] = useState("");
  const [heroImageUploading, setHeroImageUploading] = useState(false);
  const [spunEnabledDraft, setSpunEnabledDraft] = useState(cat?.spunAvailability?.enabled !== false);
  const [spunMessageDraft, setSpunMessageDraft] = useState(
    cat?.spunAvailability?.message ||
    "Spun honey is temporarily unavailable. Warm weather can soften or melt its whipped texture."
  );
  const [spunSaveState, setSpunSaveState] = useState("");
  const [spunBlockedHelp, setSpunBlockedHelp] = useState("");
  const [newDay, setNewDay] = useState("");
  const [blockDay, setBlockDay] = useState("");
  const [err, setErr] = useState(null);

  const pull = useCallback(async () => {
    try {
      const [o, s, d, r, cr, pa] = await Promise.all([
        api.listOrders(),
        api.listSubs(),
        api.listAllMarketDates(),
        api.listRetailLocations(),
        api.listCustomerRequests(),
        api.listAdminPartnerProgramApplications(),
      ]);
      setOrders(o);
      setSubs(s);
      setDates(d);
      setRetailLocations(r);
      setCustomerRequests(cr);
      setPartnerProgramApplications(pa);
    } catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { pull(); }, [pull]);
  useEffect(() => {
    const timer = setInterval(pull, 30000);
    return () => clearInterval(timer);
  }, [pull]);

  useEffect(() => {
    setSpunEnabledDraft(cat?.spunAvailability?.enabled !== false);
    setSpunMessageDraft(
      cat?.spunAvailability?.message ||
      "Spun honey is temporarily unavailable. Warm weather can soften or melt its whipped texture."
    );
  }, [cat?.spunAvailability?.enabled, cat?.spunAvailability?.message]);

  useEffect(() => {
    setHeroImageDraft(cat?.homepageHeroImage || "");
  }, [cat?.homepageHeroImage]);

  useEffect(() => {
    const existing = Array.isArray(cat?.topPicks) ? cat.topPicks : [];
    const defaults = [
      { flavor_id: cat?.flavors?.find((f) => f.name === "Blueberry")?.id || null, tagline: "Best Seller", image_url: "/nf-top-blueberry.png", active: true },
      { flavor_id: cat?.flavors?.find((f) => f.name === "Cinnamon")?.id || null, tagline: "Warm & Cozy", image_url: "/nf-top-cinnamon.png", active: true },
      { flavor_id: cat?.flavors?.find((f) => f.name === "Jalapeño Lime")?.id || null, tagline: "Bright & Bold", image_url: "/nf-top-jalapeno-lime.png", active: true },
      { flavor_id: cat?.flavors?.find((f) => f.name === "Hot Thai Pepper")?.id || null, tagline: "Bring the Heat", image_url: "/nf-top-hot-thai.png", active: true },
    ];
    setTopPickDrafts((existing.length ? existing : defaults).map((pick) => ({ ...pick })));
  }, [cat?.topPicks, cat?.flavors]);

  const guard = async (fn) => {
    try {
      await fn();
      await pull();
      await reload();
      setErr(null);
    } catch (e) { setErr(e.message); }
  };

  const checkOrderSquareStatus = async (order) => {
    try {
      const result = await api.syncOrderSquare(order.id);

      if (!result.synced) {
        setErr(
          result.message ||
          "Square has not confirmed this payment yet."
        );
        return;
      }

      await pull();
      setErr(null);

      alert(
        result.message ||
        `Square confirmed order #${order.order_no} is paid.`
      );
    } catch (error) {
      setErr(
        error.message ||
        "Square status could not be checked."
      );
    }
  };

  const saveSpunAvailability = async () => {
    setSpunSaveState("saving");

    try {
      await api.setSpunAvailability(
        spunEnabledDraft,
        spunMessageDraft
      );
      await pull();
      await reload();
      setErr(null);
      setSpunBlockedHelp("");
      setSpunSaveState("saved");
    } catch (e) {
      setErr(e.message);
      setSpunSaveState("error");
    }
  };

  const saveHomepageHeroImage = async () => {
    setHeroImageSaveState("saving");

    try {
      await api.setHomepageHeroImage(heroImageDraft);
      await reload();
      setErr(null);
      setHeroImageSaveState("saved");
    } catch (error) {
      setErr(error.message);
      setHeroImageSaveState("error");
    }
  };

  const saveTopPicks = async () => {
    setTopPickSaveState("saving");

    try {
      await api.setTopPicks(topPickDrafts);
      await pull();
      await reload();

      setErr(null);
      setTopPickSaveState("saved");
    } catch (error) {
      setErr(error.message);
      setTopPickSaveState("error");
    }
  };

  const updateTopPick = (index, patch) => {
    setTopPickSaveState("unsaved");
    setTopPickDrafts((current) =>
      current.map((pick, i) => i === index ? { ...pick, ...patch } : pick)
    );
  };

  const moveTopPick = (index, direction) => {
    setTopPickSaveState("unsaved");
    setTopPickDrafts((current) => {
      const nextIndex = index + direction;

      if (
        nextIndex < 0 ||
        nextIndex >= current.length
      ) {
        return current;
      }

      const next = [...current];

      [next[index], next[nextIndex]] = [
        next[nextIndex],
        next[index],
      ];

      return next.map((pick, position) =>
        position === 0
          ? pick
          : { ...pick, limited: false }
      );
    });
  };

  const addTopPickSlot = () => {
    setTopPickSaveState("unsaved");
    setTopPickDrafts((current) => [
      ...current,
      {
        flavor_id: null,
        tagline: "",
        image_url: "",
        active: true,
        limited: false,
        limited_label: "Limited Release",
        limited_message:
          "Small batch. Once it’s gone, it’s gone.",
        remaining: 0,
      },
    ].slice(0, 8));
  };

  const activeOrders = orders.filter((o) => !o.archived_at);
  const archivedOrders = orders.filter((o) => !!o.archived_at);
  const isPaymentPending = (order) =>
    Boolean(
      order.requires_prepay &&
      !order.paid &&
      order.status === "open"
    );
  const standardPendingPaymentOrders = activeOrders.filter(
    (o) => o.method !== "market" && isPaymentPending(o)
  );
  const standardActiveOrders = activeOrders.filter(
    (o) => o.method !== "market" && !isPaymentPending(o)
  );
  const standardArchivedOrders = archivedOrders.filter((o) => o.method !== "market");
  const marketPickupOrders = activeOrders.filter((o) => o.method === "market");
  const marketPaymentPendingCount =
    marketPickupOrders.filter(isPaymentPending).length;
  const marketReadyCount = marketPickupOrders.filter(
    (o) =>
      !["done", "cancelled"].includes(o.status) &&
      !isPaymentPending(o)
  ).length;
  const orderPool =
    orderView === "archived"
      ? standardArchivedOrders
      : orderView === "pending"
        ? standardPendingPaymentOrders
        : standardActiveOrders;
  const shownOrders = orderPool.filter((o) => !q ||
    o.order_no.includes(q.trim()) || o.name.toLowerCase().includes(q.trim().toLowerCase()));
  const shownMarketPickups = marketPickupOrders.filter((o) => !q ||
    o.order_no.includes(q.trim()) ||
    o.name.toLowerCase().includes(q.trim().toLowerCase()) ||
    String(o.market_dates?.venues?.name || "").toLowerCase().includes(q.trim().toLowerCase()));
  const openCount = standardActiveOrders.filter((o) => o.status === "open").length;
  const marketOpenCount = marketPickupOrders.filter((o) => !["done", "cancelled"].includes(o.status)).length;

  const orderChanges = (order) =>
    [...(order.order_item_changes || [])].sort(
      (a, b) => new Date(b.changed_at || 0) - new Date(a.changed_at || 0)
    );

  const changedAt = (value) => {
    if (!value) return "";
    return new Date(value).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const activeSubs = subs.filter((s) => !s.archived_at);
  const archivedSubs = subs.filter((s) => !!s.archived_at);
  const shownSubs = subView === "archived" ? archivedSubs : activeSubs;
  const activeSubCount = activeSubs.filter((s) => s.status === "active").length;

  const subscriptionDeliveryZone = (subscription) => {
    if (!subscription || subscription.method !== "delivery") return null;

    const zip = String(subscription.delivery_zip || "")
      .replace(/\D/g, "")
      .slice(0, 5);

    if (zip) {
      const zipMatch = (cat?.zones || []).find(
        (zone) =>
          Array.isArray(zone.zips) &&
          zone.zips.map(String).includes(zip)
      );

      if (zipMatch) return zipMatch;
    }

    return (
      (cat?.zones || []).find(
        (zone) => zone.id === subscription.zone_id
      ) || null
    );
  };

  const openRequests = customerRequests.filter((request) => request.status !== "resolved");
  const resolvedRequests = customerRequests.filter((request) => request.status === "resolved");
  const shownRequests = requestView === "resolved" ? resolvedRequests : openRequests;
  const newRequestCount = customerRequests.filter((request) => request.status === "new").length;
  const newPartnerApplicationCount = partnerProgramApplications.filter((application) => application.status === "pending").length;

  const today = api.today();

  const fulfillmentDateForOrder = (order) => {
    if (order.method === "market") {
      return order.market_dates?.day || order.delivery_day || "";
    }

    if (order.method === "delivery") {
      return order.delivery_day || "";
    }

    return "";
  };

  const deliveryZoneForOrder = (order) => {
    if (order.method !== "delivery") return null;

    const directZone = (cat?.zones || []).find(
      (zone) => zone.id === order.zone_id
    );

    if (directZone) return directZone;

    const orderZip = String(order.zip || "")
      .replace(/\D/g, "")
      .slice(0, 5);

    if (!orderZip) return null;

    return (cat?.zones || []).find(
      (zone) =>
        Array.isArray(zone.zips) &&
        zone.zips.map(String).includes(orderZip)
    ) || null;
  };

  const fulfillmentWindowForOrder = (order) => {
    if (order.method === "delivery") {
      const zone = deliveryZoneForOrder(order);
      return zone?.window_label || zone?.day_label || "Scheduled delivery";
    }

    if (order.method === "market") {
      return (
        order.market_dates?.hours ||
        order.market_dates?.venues?.hours ||
        "Market hours"
      );
    }

    return "Ship ASAP";
  };

  const fulfillmentMethodLabel = (order) =>
    `${order.isHoneyClub ? "Honey Club · " : ""}${
      order.method === "market"
        ? "Market Pickup"
        : order.method === "delivery"
          ? "Local Delivery"
          : "Shipping"
    }`;

  const fulfillmentLocationForOrder = (order) => {
    if (order.method === "market") {
      const venueName =
        order.market_dates?.venues?.name ||
        "Market pickup";

      const whereAt =
        order.market_dates?.where_at ||
        order.market_dates?.venues?.where_at ||
        "";

      return [venueName, whereAt].filter(Boolean).join(" · ");
    }

    const cityLine = [
      order.city,
      order.zip ? `MI ${order.zip}` : "",
    ].filter(Boolean).join(", ");

    return [order.address, cityLine].filter(Boolean).join(" · ");
  };

  const fulfillmentOrderReady = (order) =>
    !order.archived_at &&
    !isPaymentPending(order) &&
    !["done", "cancelled", "noshow"].includes(order.status);

  const dueTodayOrders = activeOrders.filter(
    (order) =>
      fulfillmentOrderReady(order) &&
      ["delivery", "market"].includes(order.method) &&
      fulfillmentDateForOrder(order) === today
  );

  const overdueFulfillmentOrders = activeOrders.filter((order) => {
    if (
      !fulfillmentOrderReady(order) ||
      !["delivery", "market"].includes(order.method)
    ) {
      return false;
    }

    const dueDay = fulfillmentDateForOrder(order);
    return Boolean(dueDay && dueDay < today);
  });

  const upcomingFulfillmentOrders = activeOrders
    .filter((order) => {
      if (
        !fulfillmentOrderReady(order) ||
        !["delivery", "market"].includes(order.method)
      ) {
        return false;
      }

      const dueDay = fulfillmentDateForOrder(order);
      return Boolean(dueDay && dueDay > today);
    })
    .sort((a, b) =>
      String(fulfillmentDateForOrder(a)).localeCompare(
        String(fulfillmentDateForOrder(b))
      )
    );

  const openShippingOrders = activeOrders.filter(
    (order) =>
      fulfillmentOrderReady(order) &&
      order.method === "ship" &&
      !(order.order_items?.length > 0 && order.order_items.every(item => item.item_kind === "hive_sponsorship"))
  );

  // Subscription boxes are a read-only projection of the existing
  // Honey Club subscriptions, NOT duplicate rows in the orders table.
  const honeyClubFulfillmentEntries = buildHoneyClubFulfillmentEntries(
    subs,
    cat?.plans || [],
    cat?.marketDates || [],
    today
  );
  const actionableHoneyClubEntries = honeyClubFulfillmentEntries.filter(
    (entry) => !entry.needsReview
  );
  const overdueHoneyClubEntries = actionableHoneyClubEntries.filter(
    (entry) => entry.delivery_day && entry.delivery_day < today
  );
  const todayHoneyClubEntries = actionableHoneyClubEntries.filter(
    (entry) => entry.delivery_day === today
  );
  const upcomingHoneyClubEntries = actionableHoneyClubEntries
    .filter((entry) => entry.delivery_day && entry.delivery_day > today)
    .sort((a, b) => a.delivery_day.localeCompare(b.delivery_day));
  const reviewHoneyClubEntries = honeyClubFulfillmentEntries.filter(
    (entry) => entry.needsReview
  );
  // One future schedule for BOTH customer orders and Honey Club boxes.
  const allUpcomingFulfillmentEntries = getUpcomingFulfillmentEntries(
    upcomingFulfillmentOrders,
    upcomingHoneyClubEntries,
    today
  );

  const fulfillmentQueue = [
    ...overdueFulfillmentOrders,
    ...overdueHoneyClubEntries,
    ...dueTodayOrders,
    ...todayHoneyClubEntries,
    ...allUpcomingFulfillmentEntries,
    ...openShippingOrders,
    ...reviewHoneyClubEntries,
  ].filter(
    (order, index, list) =>
      list.findIndex((candidate) => candidate.id === order.id) === index
  );
  const dueTodayFulfillmentCount = dueTodayOrders.length + todayHoneyClubEntries.length;
  const upcomingFulfillmentCount = allUpcomingFulfillmentEntries.length;
  const overdueFulfillmentCount = overdueFulfillmentOrders.length + overdueHoneyClubEntries.length;
  const fulfillmentReviewCount = reviewHoneyClubEntries.length;

  const fulfillmentJarCount = fulfillmentQueue.reduce(
    (sum, order) =>
      sum + (order.isHoneyClub
        ? (order.needsReview ? 0 : Number(order.jarCount || 0))
        : (order.order_items || []).reduce(
            (itemSum, item) => itemSum + (item.item_kind === "hive_sponsorship" ? 0 : Number(item.qty || 0)), 0
          )),
    0
  );

  // One detail set per counter, using the same source arrays as its count.
  const jarsForFulfillmentEntry = (order) => order.isHoneyClub
    ? (order.needsReview ? 0 : Number(order.jarCount || 0))
    : (order.order_items || []).reduce(
        (sum, item) => sum + (item.item_kind === "hive_sponsorship" ? 0 : Number(item.qty || 0)), 0
      );
  const fulfillmentFocusEntries = (() => {
    if (fulfillmentFocus === "Honey Club")
      return fulfillmentQueue.filter((entry) => entry.isHoneyClub);
    if (fulfillmentFocus === "Needs Review")
      return fulfillmentQueue.filter((entry) => entry.needsReview);
    if (fulfillmentFocus === "Due Today") {
      const dueIds = new Set([...dueTodayOrders, ...todayHoneyClubEntries].map((entry) => entry.id));
      return fulfillmentQueue.filter((entry) => dueIds.has(entry.id));
    }
    if (fulfillmentFocus === "Upcoming") return allUpcomingFulfillmentEntries;
    if (fulfillmentFocus === "Overdue") {
      const overdueIds = new Set([...overdueFulfillmentOrders, ...overdueHoneyClubEntries].map((entry) => entry.id));
      return fulfillmentQueue.filter((entry) => overdueIds.has(entry.id));
    }
    if (fulfillmentFocus === "Jars to Fill")
      return fulfillmentQueue.filter((entry) => jarsForFulfillmentEntry(entry) > 0);
    return fulfillmentQueue;
  })();
  // Every selection filters the original cards; Upcoming ALSO has its detailed schedule.
  const visibleFulfillmentQueue = fulfillmentFocus
    ? fulfillmentFocusEntries : fulfillmentQueue;
  const fulfillmentFocusDescription = {
    Queue: "Every order and subscription box awaiting fulfillment or review, including unscheduled shipping orders.",
    "Honey Club": "Only Honey Club boxes. Review each member's plan, delivery date and preferences below.",
    "Needs Review": "Subscriptions requiring payment, schedule or fulfillment confirmation before release.",
    "Due Today": "Orders and Honey Club boxes scheduled for today. Open shipping orders are listed under Queue.",
    Upcoming: "Every future dated order and Honey Club box, sorted by schedule.",
    Overdue: "Orders and Honey Club boxes scheduled before today and still waiting to be fulfilled.",
    "Jars to Fill": "Total jars across actionable orders and Honey Club boxes, with a breakdown by order below. Needs Review boxes are excluded until verified.",
  };

  const fulfillmentDayLabel = new Date(
    `${today}T12:00:00`
  ).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const fulfillmentStatusForOrder = (order) => {
    if (order.isHoneyClub && order.needsReview) {
      return {
        label: "NEEDS REVIEW · HONEY CLUB",
        background: "#FFF0DD",
        border: "#D69D32",
        color: "#784B00",
      };
    }
    if (order.method === "ship") {
      return {
        label: "SHIP ASAP",
        background: "#E8F5FF",
        border: "#73BCE8",
        color: "#0A5582",
      };
    }

    const dueDay = fulfillmentDateForOrder(order);

    if (dueDay && dueDay < today) {
      return {
        label: `OVERDUE · ${fmt(parseDay(dueDay))}`,
        background: "#FFF0F0",
        border: "#D96A6A",
        color: "#8B1E1E",
      };
    }

    if (dueDay && dueDay > today) {
      return {
        label: `UPCOMING · ${fmt(parseDay(dueDay))} · ${fulfillmentWindowForOrder(order)}`,
        background: "#EEF7FF",
        border: "#73BCE8",
        color: "#0A5582",
      };
    }

    return {
      label: `TODAY · ${fulfillmentWindowForOrder(order)}`,
      background: "#FFF8D8",
      border: "#E2B62F",
      color: "#6A4300",
    };
  };

  const fulfillmentItemsText = (order) =>
    order.isHoneyClub
      ? `${order.planName} · ${order.planContents}`
      : (order.order_items || [])
      .map(
        (item) =>
          `${item.qty}x ${item.size_label} ${
            item.type === "spun" ? "Spun" : "Regular"
          } - ${item.flavor_name}`
      )
      .join("; ");

  const csvCell = (value) =>
    `"${String(value ?? "").replace(/"/g, '""')}"`;

  const exportFulfillmentCsv = () => {
    const header = [
      "Priority",
      "Order",
      "Category",
      "Customer",
      "Method",
      "Due Date",
      "Delivery / Pickup Window",
      "Location",
      "Phone",
      "Email",
      "Items",
      "Notes",
      "Placed",
    ];

    const rows = fulfillmentQueue.map((order) => {
      const dueDay =
        order.method === "ship"
          ? ""
          : fulfillmentDateForOrder(order);

      return [
        fulfillmentStatusForOrder(order).label,
        `#${order.order_no}`,
        order.isHoneyClub ? "Honey Club" : "Standard order",
        order.name,
        fulfillmentMethodLabel(order),
        dueDay,
        fulfillmentWindowForOrder(order),
        fulfillmentLocationForOrder(order),
        order.phone,
        order.email,
        fulfillmentItemsText(order),
        order.notes || "",
        order.placed_at
          ? new Date(order.placed_at).toLocaleString()
          : "",
      ];
    });

    const csv = [header, ...rows]
      .map((row) => row.map(csvCell).join(","))
      .join("\\n");

    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `NectarFusions-Fulfillment-Queue-${today}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const escapeFulfillmentHtml = (value) =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");

  const printFulfillmentSheet = () => {
    const printWindow = window.open(
      "",
      "_blank",
      "width=1100,height=850"
    );

    if (!printWindow) {
      alert(
        "Your browser blocked the print window. Allow pop-ups for this site and try again."
      );
      return;
    }

    const orderCards = fulfillmentQueue.length
      ? fulfillmentQueue
          .map((order) => {
            const status = fulfillmentStatusForOrder(order);
            const location =
              fulfillmentLocationForOrder(order) ||
              "No location listed";

            const itemLines = order.isHoneyClub
              ? `<li>${escapeFulfillmentHtml(fulfillmentItemsText(order))}</li>`
              : (order.order_items || [])
              .map(
                (item) =>
                  `<li>${escapeFulfillmentHtml(
                    (item.item_kind === "hive_sponsorship"
                      ? `${item.qty}x Annual Hive Sponsorship - ${item.flavor_name}`
                      : `${item.qty}x ${item.size_label} ${item.type === "spun" ? "Spun" : "Regular"} - ${item.flavor_name}`)
                  )}</li>`
              )
              .join("");

            return `
              <article class="order-card">
                <div class="order-head">
                  <div>
                    <div class="priority">${escapeFulfillmentHtml(
                      status.label
                    )}</div>
                    <h2>#${escapeFulfillmentHtml(
                      order.order_no
                    )} · ${escapeFulfillmentHtml(order.name)}</h2>
                  </div>
                  <div class="method">${escapeFulfillmentHtml(
                    fulfillmentMethodLabel(order)
                  )}</div>
                </div>

                <div class="meta">
                  <div>
                    <span>When</span>
                    <strong>${escapeFulfillmentHtml(
                      fulfillmentWindowForOrder(order)
                    )}</strong>
                  </div>
                  <div>
                    <span>Where</span>
                    <strong>${escapeFulfillmentHtml(location)}</strong>
                  </div>
                  <div>
                    <span>Contact</span>
                    <strong>${escapeFulfillmentHtml(
                      [order.phone, order.email]
                        .filter(Boolean)
                        .join(" · ")
                    )}</strong>
                  </div>
                </div>

                <div class="items">
                  <span>Fill</span>
                  <ul>${itemLines}</ul>
                </div>

                ${
                  order.notes
                    ? `<div class="notes"><strong>Notes:</strong> ${escapeFulfillmentHtml(
                        order.notes
                      )}</div>`
                    : ""
                }
              </article>
            `;
          })
          .join("")
      : `<div class="empty">No orders need fulfillment today.</div>`;

    printWindow.document.write(`
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>NectarFusions Fulfillment ${escapeFulfillmentHtml(
            today
          )}</title>
          <style>
            * { box-sizing: border-box; }
            body {
              margin: 0;
              padding: 32px;
              color: #202020;
              font-family: Arial, Helvetica, sans-serif;
              background: #fff;
            }
            header {
              display: flex;
              justify-content: space-between;
              gap: 24px;
              align-items: flex-end;
              padding-bottom: 18px;
              border-bottom: 3px solid #e2b62f;
            }
            .brand {
              font-size: 13px;
              font-weight: 900;
              letter-spacing: .14em;
              text-transform: uppercase;
              color: #8a5a00;
            }
            h1 {
              margin: 5px 0 0;
              font-size: 34px;
              line-height: 1;
            }
            .date {
              text-align: right;
              font-size: 14px;
              line-height: 1.5;
            }
            .summary {
              display: grid;
              grid-template-columns: repeat(6, 1fr);
              gap: 10px;
              margin: 18px 0;
            }
            .summary div {
              padding: 12px;
              border: 1px solid #ddd;
              border-radius: 8px;
            }
            .summary span,
            .meta span,
            .items > span {
              display: block;
              margin-bottom: 4px;
              font-size: 10px;
              font-weight: 900;
              letter-spacing: .1em;
              text-transform: uppercase;
              color: #777;
            }
            .summary strong {
              font-size: 22px;
            }
            .order-card {
              break-inside: avoid;
              margin: 0 0 14px;
              padding: 16px;
              border: 1.5px solid #b9b9b9;
              border-radius: 10px;
            }
            .order-head {
              display: flex;
              justify-content: space-between;
              gap: 20px;
              align-items: flex-start;
            }
            .priority {
              margin-bottom: 4px;
              font-size: 11px;
              font-weight: 900;
              letter-spacing: .08em;
              color: #8a5a00;
            }
            h2 {
              margin: 0;
              font-size: 20px;
            }
            .method {
              flex: 0 0 auto;
              padding: 6px 9px;
              border: 1px solid #bbb;
              border-radius: 999px;
              font-size: 11px;
              font-weight: 800;
            }
            .meta {
              display: grid;
              grid-template-columns: .8fr 1.4fr 1.2fr;
              gap: 12px;
              margin: 14px 0;
              padding: 12px 0;
              border-top: 1px solid #ddd;
              border-bottom: 1px solid #ddd;
            }
            .meta strong {
              font-size: 12px;
              line-height: 1.4;
            }
            .items ul {
              margin: 6px 0 0;
              padding-left: 20px;
              font-size: 13px;
              line-height: 1.55;
            }
            .notes {
              margin-top: 10px;
              padding: 9px 10px;
              border-radius: 7px;
              background: #f6f3ec;
              font-size: 12px;
              line-height: 1.45;
            }
            .empty {
              padding: 40px;
              border: 1px solid #ddd;
              text-align: center;
            }
            footer {
              margin-top: 16px;
              font-size: 10px;
              color: #777;
              text-align: center;
            }
            @media print {
              body { padding: 0; }
            }
          </style>
        </head>
        <body>
          <header>
            <div>
              <div class="brand">NectarFusions · Back Room</div>
              <h1>Fulfillment Queue</h1>
            </div>
            <div class="date">
              <strong>${escapeFulfillmentHtml(
                fulfillmentDayLabel
              )}</strong><br />
              Generated ${escapeFulfillmentHtml(
                new Date().toLocaleString()
              )}
            </div>
          </header>

          <section class="summary">
            <div>
              <span>Total queue</span>
              <strong>${fulfillmentQueue.length}</strong>
            </div>
            <div>
              <span>Due today</span>
              <strong>${dueTodayFulfillmentCount}</strong>
            </div>
            <div>
              <span>Upcoming</span>
              <strong>${upcomingFulfillmentCount}</strong>
            </div>
            <div>
              <span>Overdue</span>
              <strong>${overdueFulfillmentCount}</strong>
            </div>
            <div>
              <span>Total jars</span>
              <strong>${fulfillmentJarCount}</strong>
            </div>
            <div>
              <span>Needs review</span>
              <strong>${fulfillmentReviewCount}</strong>
            </div>
          </section>

          ${orderCards}

          <footer>
            Payment-pending orders are excluded until payment is confirmed.
          </footer>

          <script>
            window.addEventListener("load", () => {
              window.print();
            });
          <\/script>
        </body>
      </html>
    `);

    printWindow.document.close();
  };

  const flavorCategoryOptions = [
    { id: "core", label: "Core Collection" },
    { id: "seasonal", label: "Seasonal Special" },
    { id: "limited", label: "Limited Flavor" },
    { id: "other", label: "Other" },
  ];

  const flavorCategoryMap =
    cat?.flavorCategories &&
    typeof cat.flavorCategories === "object"
      ? cat.flavorCategories
      : {};

  const flavorCategoryFor = (flavorId) =>
    flavorCategoryMap[String(flavorId)] || "other";

  const categoryRank = new Map(
    flavorCategoryOptions.map((category, index) => [
      category.id,
      index,
    ])
  );

  const sortedFlavors = [...(cat?.flavors || [])].sort((a, b) => {
    const categoryDifference =
      (categoryRank.get(flavorCategoryFor(a.id)) ?? 99) -
      (categoryRank.get(flavorCategoryFor(b.id)) ?? 99);

    if (categoryDifference !== 0) return categoryDifference;

    return String(a.name || "").localeCompare(
      String(b.name || ""),
      undefined,
      { sensitivity: "base" }
    );
  });

  // The 16 Back Room tools remain unchanged; only their navigation is grouped.
  // Using adminTab as the single source of truth also keeps internal links
  // (such as Review in Honey Club) in sync with the correct main category.
  const adminNavigationGroups = [
    {
      id: "orders",
      label: "Orders",
      description: "Prepare, fulfill, ship, and support customer orders.",
      items: [
        ["fulfillment", `Fulfillment Queue (${fulfillmentQueue.length})`],
        ["orders", "All Orders"],
        ["pastCustomers", "Past Customers"],
        ["subscriptions", `Honey Club (${activeSubs.length})`],
        ["shippingLabels", "Shipping Labels"],
        ["requests", newRequestCount ? `Order Help (${newRequestCount})` : "Order Help"],
        ["customerAccounts", "Customer Accounts"],
      ],
    },
    {
      id: "markets",
      label: "Markets",
      description: "Pickup orders and upcoming market dates.",
      items: [
        ["marketPickups", marketOpenCount ? `Market Pickups (${marketOpenCount})` : "Market Pickups"],
        ["markets", "Market Schedule"],
      ],
    },
    {
      id: "inventory",
      label: "Inventory",
      description: "Keep products, stock, and flavor requests organized.",
      items: [
        ["inventory", "Flavors & Inventory"],
        ["lotTracking", "Lot Tracking"],
        ["flavorRequests", "Flavor Requests"],
      ],
    },
    {
      id: "partners",
      label: "Partners",
      description: "Manage retail relationships and business opportunities.",
      items: [
        ["partnerCommerce", newPartnerApplicationCount ? `Partner Commerce (${newPartnerApplicationCount})` : "Partner Commerce"],
        ["partnerEvents", "Partner Events"],
        ["partnerResources", "Partner Resources"],
        ["retail", "Retail Locator"],
      ],
    },
    {
      id: "website",
      label: "Website",
      description: "Manage storefront highlights and customer reviews.",
      items: [
        ["homepage", "Homepage Image"],
        ["topPicks", "Top Picks"],
        ["reviews", "Reviews"],
        ["newsletter", "Newsletter"],
      ],
    },
  ];
  const activeNavigationGroup =
    adminNavigationGroups.find((group) =>
      group.items.some(([tabId]) => tabId === adminTab)
    ) || adminNavigationGroups[0];
  const categoryAttentionCounts = {
    orders: dueTodayFulfillmentCount + overdueFulfillmentCount + fulfillmentReviewCount + newRequestCount,
    partners: newPartnerApplicationCount,
  };

  return (
    <div className="nf"><style>{CSS}</style>
      <Header eyebrow="Admin" title="THE BACK ROOM" right={
        <>
          <button className="btn ghost" onClick={onSignOut}
            style={{ padding: "6px 10px", fontSize: 11, color: c.tan }}>Sign out</button>
          <button className="btn solid" onClick={onExit}
            style={{ padding: "8px 16px", fontSize: 13 }}>Done</button>
        </>
      } />

      <div className="nf-wrap nf-admin-workspace-shell" style={{ paddingTop: 22 }}>
      <style>{`
        /* V5: proposed five-across main navigation, no side panel. */
        .nf-admin-workspace-shell {
          padding-left: clamp(20px, 3vw, 30px) !important;
          padding-right: clamp(20px, 3vw, 30px) !important;
        }
        .nf-admin-workspace {
          display: flex;
          flex-direction: column;
          align-items: stretch;
          gap: clamp(14px, 2vw, 22px);
          min-width: 0;
        }
        .nf-admin-category-list {
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          gap: clamp(6px, 1vw, 12px);
          min-width: 0;
          margin: 0;
          padding: 0;
        }
        .nf-admin-category-button {
          position: relative;
          appearance: none;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-width: 0;
          min-height: 89px;
          padding: 14px 7px;
          border: 1px solid #E2D4BD;
          border-radius: 13px;
          background: #F7F3EC;
          color: #4A3313;
          font-family: inherit;
          font-size: 13px;
          font-weight: 850;
          line-height: 1.2;
          text-align: center;
          cursor: pointer;
          transition: background 120ms ease, border-color 120ms ease;
        }
        .nf-admin-category-button:hover { background: #FFF3D3; border-color: #C99536; }
        .nf-admin-category-button[aria-current="page"] {
          background: #F7C41C;
          border-color: #C18B14;
          box-shadow: inset 0 0 0 1px rgba(134,87,0,.10);
        }
        .nf-admin-category-button svg { width: 26px; height: 26px; flex: 0 0 auto; }
        .nf-admin-category-label { max-width: 100%; overflow-wrap: anywhere; }
        .nf-admin-attention {
          position: absolute;
          top: 5px;
          right: 5px;
          min-width: 18px;
          height: 18px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 0 4px;
          border-radius: 999px;
          background: #4A3313;
          color: white;
          font-size: 10px;
          font-weight: 900;
          line-height: 1;
        }
        .nf-admin-main-content { min-width: 0; width: 100%; }
        .nf-admin-section-tools {
          padding: clamp(14px, 2.1vw, 20px);
          margin: 0 0 22px;
          border: 1px solid #E6DCCB;
          border-radius: 15px;
          background: #FAF8F4;
          min-width: 0;
        }
        .nf-admin-navigation-title {
          margin: 0;
          font-size: clamp(20px, 2.2vw, 25px);
          line-height: 1.2;
          color: #4A3313;
          font-weight: 900;
        }
        .nf-admin-navigation-subtitle {
          margin: 5px 0 13px;
          color: #7B5821;
          font-size: 12.5px;
          line-height: 1.45;
        }
        .nf-admin-subtabs {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
          gap: 8px;
          min-width: 0;
        }
        .nf-admin-subtab {
          appearance: none;
          min-width: 0;
          min-height: 44px;
          display: flex;
          align-items: center;
          justify-content: flex-start;
          gap: 7px;
          padding: 10px 12px;
          border: 1px solid #DDD0B9;
          border-radius: 10px;
          background: #FFF;
          color: #4A3313;
          font-family: inherit;
          font-size: 12.5px;
          font-weight: 750;
          text-align: left;
          line-height: 1.35;
          cursor: pointer;
        }
        .nf-admin-subtab:hover { background: #FFF7E5; }
        .nf-admin-subtab[aria-current="page"] {
          background: #FFE8A3;
          border-color: #D3A344;
          font-weight: 900;
        }
        .nf-admin-subtab-chevron { flex: 0 0 auto; color: #886529; }
        .nf-admin-category-button:focus-visible, .nf-admin-subtab:focus-visible {
          outline: 3px solid #2172A1;
          outline-offset: 2px;
        }
        @media (max-width: 600px) {
          .nf-admin-workspace-shell {
            padding-left: 22px !important;
            padding-right: 22px !important;
          }
          .nf-admin-category-list { gap: 5px; }
          .nf-admin-category-button {
            min-height: 76px;
            border-radius: 10px;
            padding: 10px 2px;
            gap: 6px;
            font-size: 10px;
            letter-spacing: -.2px;
          }
          .nf-admin-category-button svg { width: 22px; height: 22px; }
          .nf-admin-section-tools { padding: 13px; }
          .nf-admin-subtabs { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .nf-admin-subtab { padding: 10px 9px; font-size: 11.5px; }
        }
        @media (max-width: 360px) {
          .nf-admin-category-button { font-size: 9px; }
          .nf-admin-category-button svg { width: 20px; height: 20px; }
          .nf-admin-subtabs { grid-template-columns: minmax(0, 1fr); }
        }
      `}</style>
        {err && <div className="err" style={{ marginBottom: 16 }}>{err}</div>}
        {fulfillmentPreviewReadOnly && adminTab !== "fulfillment" && (
          <div className="card" role="status" style={{
            padding: "11px 13px", marginBottom: 16, background: "#FFF7DD",
            borderColor: "#E2B62F", color: c.darkBrown, fontSize: 12.5,
            lineHeight: 1.5,
          }}>
            <strong>RECOVERED BACKROOM · REVIEW MODE</strong>
            <span>{" "}Other admin tools may still connect to live data. Use test accounts only; do not change
              live records while validating this recovered interface.</span>
          </div>
        )}

        <div className="nf-admin-workspace nf-admin-top-nav-v5">
          <nav className="nf-admin-category-list" aria-label="Back Room main navigation">
            {adminNavigationGroups.map((group) => {
              const selected = group.id === activeNavigationGroup.id;
              const attention = categoryAttentionCounts[group.id] || 0;
              return (
                <button
                  key={group.id}
                  type="button"
                  className="nf-admin-category-button"
                  aria-current={selected ? "page" : undefined}
                  onClick={() => {
                    if (!selected) {
                      setAdminTab(group.items[0][0]);
                      setQ("");
                    }
                  }}
                >
                  <BackRoomNavIcon id={group.id} />
                  <span className="nf-admin-category-label">{group.label}</span>
                  {attention > 0 && (
                    <span className="nf-admin-attention" aria-label={`${attention} items needing attention`}>
                      {attention}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
          <main className="nf-admin-main-content" id="nf-admin-section-content">
            <section className="nf-admin-section-tools" aria-label={`${activeNavigationGroup.label} tools`}>
              <h2 className="nf-admin-navigation-title">{activeNavigationGroup.label}</h2>
              <p className="nf-admin-navigation-subtitle">{activeNavigationGroup.description}</p>
              <nav className="nf-admin-subtabs" aria-label={`${activeNavigationGroup.label} subtabs`}>
                {activeNavigationGroup.items.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className="nf-admin-subtab"
                    aria-current={adminTab === id ? "page" : undefined}
                    onClick={() => { setAdminTab(id); setQ(""); }}
                  >
                    <span className="nf-admin-subtab-chevron" aria-hidden="true">›</span>
                    <span>{label}</span>
                  </button>
                ))}
              </nav>
            </section>
        {adminTab === "reviews" && (
          <AdminReviewsPanel flavors={cat.flavors ?? []} />
        )}

        {adminTab === "lotTracking" && <AdminLotTracking readOnly={fulfillmentPreviewReadOnly} />}

        {adminTab === "flavorRequests" && (
          <AdminFlavorRequestsPanel />
        )}

        {adminTab === "fulfillment" && (
          <>
            {fulfillmentPreviewReadOnly && (
              <div className="card" role="status" style={{ padding: 12, marginBottom: 12,
                background: "#FFF7DD", borderColor: "#E2B62F", color: c.darkBrown }}>
                <strong>LOCAL PREVIEW · READ ONLY</strong>
                <div style={{ fontSize: 12, marginTop: 3 }}>
                  This preview reads existing records, but queue completion buttons are disabled.
                  Do not change customer or billing settings elsewhere while previewing.
                </div>
              </div>
            )}
            <section
              style={{
                marginBottom: 16,
                padding: 18,
                border: "2px solid #E2B62F",
                borderRadius: 16,
                background:
                  "linear-gradient(135deg,#FFFDF6 0%,#FFF6D8 100%)",
                boxShadow: "0 12px 28px rgba(74,51,19,.08)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: 14,
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <div className="eyebrow">
                    Daily prep sheet · {fulfillmentDayLabel}
                  </div>
                  <div
                    className="display"
                    style={{
                      marginTop: 5,
                      fontSize: "clamp(34px,6vw,48px)",
                      color: c.darkBrown,
                      lineHeight: .95,
                    }}
                  >
                    FULFILLMENT QUEUE
                  </div>
                  <p
                    style={{
                      maxWidth: 620,
                      margin: "8px 0 0",
                      color: c.brown,
                      fontSize: 13.5,
                      lineHeight: 1.55,
                    }}
                  >
                    Paid orders and Honey Club boxes appear together.
                    Overdue work is first, then today, upcoming deliveries,
                    shipping, and memberships needing review. Unpaid pending
                    subscriptions stay out until payment is verified.
                  </p>
                </div>

                <button
                  type="button"
                  className="btn"
                  style={{
                    padding: "9px 13px",
                    fontSize: 12.5,
                  }}
                  onClick={pull}
                >
                  Refresh now
                </button>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(auto-fit,minmax(105px,1fr))",
                  gap: 8,
                  marginTop: 16,
                }}
              >
                {[
                  ["Queue", fulfillmentQueue.length],
                  ["Honey Club", honeyClubFulfillmentEntries.length],
                  ["Needs Review", fulfillmentReviewCount],
                  ["Due Today", dueTodayFulfillmentCount],
                  ["Upcoming", upcomingFulfillmentCount],
                  ["Overdue", overdueFulfillmentCount],
                  ["Jars to Fill", fulfillmentJarCount],
                ].map(([label, value]) => {
                  const selected = fulfillmentFocus === label;
                  const isUpcoming = label === "Upcoming";
                  return (
                    <button
                      key={label}
                      type="button"
                      className="card"
                      onClick={() => setFulfillmentFocus((current) => current === label ? null : label)}
                      aria-expanded={selected}
                      aria-controls={isUpcoming ? "nf-upcoming-fulfillment-panel" : "nf-fulfillment-focus-panel"}
                      aria-label={`${label}: ${value}. ${selected ? "Hide matching details" : "View matching details"}`}
                      style={{
                        padding: "12px 10px",
                        textAlign: "center",
                        background: selected ? "#FFF0C5" : "#FFF",
                        border: selected ? "2px solid #B88200" : "1px solid #E7DCC9",
                        cursor: "pointer",
                        width: "100%",
                        minWidth: 0,
                        fontFamily: "inherit",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        minHeight: 102,
                      }}
                    >
                      <div className="num" style={{ fontSize: 28, color: c.darkBrown }}>
                        {value}
                      </div>
                      <div style={{ marginTop: 2, fontSize: 10.5, fontWeight: 900,
                        letterSpacing: ".06em", textTransform: "uppercase", color: c.brown }}>
                        {label}
                      </div>
                      <div style={{ marginTop: 6, fontSize: 11, fontWeight: 750, color: c.darkBrown }}>
                        {selected ? "Hide details ▲" : isUpcoming ? "View full list ▼" : "View details ▼"}
                      </div>
                    </button>
                  );
                })}
              </div>

              {fulfillmentFocus && fulfillmentFocus !== "Upcoming" && (
                <section
                  id="nf-fulfillment-focus-panel"
                  className="card"
                  aria-label={`${fulfillmentFocus} fulfillment details`}
                  style={{ padding: 16, marginTop: 14, background: "#FFFFFF",
                    border: "2px solid #D8A522", scrollMarginTop: 24 }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start",
                    justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div style={{ flex: "1 1 210px", minWidth: 0 }}>
                      <h2 style={{ margin: 0, fontSize: 22, color: c.darkBrown }}>
                        {fulfillmentFocus === "Jars to Fill"
                          ? `${fulfillmentJarCount} jars to fill · ${fulfillmentFocusEntries.length} orders`
                          : `${fulfillmentFocus} · ${fulfillmentFocusEntries.length} ${fulfillmentFocusEntries.length === 1 ? "order" : "orders"}`}
                      </h2>
                      <p style={{ margin: "7px 0 4px", fontSize: 13, lineHeight: 1.55, color: c.brown }}>
                        {fulfillmentFocusDescription[fulfillmentFocus]}
                      </p>
                      <p style={{ margin: "0 0 4px", fontSize: 12.5, fontWeight: 750, color: c.darkBrown }}>
                        {fulfillmentFocusEntries.length
                          ? "Only matching order cards are shown below."
                          : "Nothing currently matches this category."}
                      </p>
                    </div>
                    <button type="button" className="btn" onClick={() => setFulfillmentFocus(null)}
                      style={{ padding: "8px 12px", fontSize: 12 }}>Show all orders</button>
                  </div>
                  {fulfillmentFocus === "Jars to Fill" && fulfillmentFocusEntries.length > 0 && (
                    <div style={{ display: "grid", gap: 9, marginTop: 12 }}>
                      {fulfillmentFocusEntries.map((entry) => (
                        <article key={`jar-breakdown:${entry.id}`}
                          style={{ padding: 12, border: "1px solid #E7DCC9", borderRadius: 10,
                            background: "#FFFCF6" }}>
                          <div style={{ display: "flex", alignItems: "baseline",
                            justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                            <strong style={{ fontSize: 14, color: c.darkBrown }}>
                              #{entry.order_no} · {entry.name}
                            </strong>
                            <strong style={{ fontSize: 14, color: c.darkBrown }}>
                              {jarsForFulfillmentEntry(entry)} {jarsForFulfillmentEntry(entry) === 1 ? "jar" : "jars"}
                            </strong>
                          </div>
                          <div style={{ marginTop: 5, fontSize: 12.5, lineHeight: 1.5,
                            color: c.brown, overflowWrap: "anywhere" }}>
                            {entry.isHoneyClub ? (
                              <>
                                <strong>{entry.planName}</strong> · {entry.planContents}
                                <div>Check Honey Club for exact selected flavors and any unspecified sizes.</div>
                              </>
                            ) : (entry.order_items || []).map((item) => (
                              <div key={item.id}>
                                {item.qty} × {item.size_label || "Size not recorded"} · {item.type === "spun" ? "Spun" : "Regular"} · {item.flavor_name}
                              </div>
                            ))}
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {fulfillmentFocus === "Upcoming" && (
                <section
                  id="nf-upcoming-fulfillment-panel"
                  aria-label="All upcoming fulfillment orders"
                  className="card"
                  style={{ padding: 16, marginTop: 14, background: "#FFF",
                    border: "2px solid #D8A522" }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start",
                    justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div>
                      <h2 style={{ margin: 0, fontSize: 23, color: c.darkBrown }}>
                        All Upcoming Fulfillment ({upcomingFulfillmentCount})
                      </h2>
                      <p style={{ margin: "6px 0 14px", fontSize: 12.5,
                        lineHeight: 1.55, color: c.brown }}>
                        Every future scheduled customer order and Honey Club box, in delivery date order.
                        Orders due today, overdue, or requiring payment review stay in their own queue sections.
                      </p>
                    </div>
                    <button type="button" className="btn" onClick={() => setFulfillmentFocus(null)}
                      style={{ padding: "7px 11px", fontSize: 12 }}>
                      Close list
                    </button>
                  </div>

                  {allUpcomingFulfillmentEntries.length === 0 ? (
                    <p style={{ padding: 12, fontSize: 13, color: c.tan }}>
                      No future scheduled orders or Honey Club boxes are awaiting fulfillment.
                    </p>
                  ) : (
                    <div style={{ display: "grid", gap: 12 }}>
                      {allUpcomingFulfillmentEntries.map((order) => {
                        const scheduledFor = fulfillmentDateForOrder(order);
                        const isMarket = order.method === "market";
                        const location = fulfillmentLocationForOrder(order);
                        const fullDate = scheduledFor
                          ? parseDay(scheduledFor).toLocaleDateString("en-US", {
                              weekday: "long", month: "long", day: "numeric", year: "numeric"
                            })
                          : "Date not scheduled";
                        return (
                          <article key={`upcoming:${order.id}`}
                            style={{ border: "1px solid #DCCEB6", borderRadius: 12,
                              padding: 14, background: "#FFFEFB" }}>
                            <div style={{ display: "flex", justifyContent: "space-between",
                              alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                              <div>
                                <div style={{ fontSize: 10, letterSpacing: ".08em",
                                  fontWeight: 900, color: c.brown, textTransform: "uppercase" }}>
                                  {order.isHoneyClub ? "Honey Club subscription" : "Customer order"}
                                </div>
                                <div style={{ fontSize: 18, fontWeight: 900,
                                  marginTop: 3, color: c.darkBrown }}>
                                  #{order.order_no} · {order.name}
                                </div>
                              </div>
                              <div style={{ background: "#FFF1C5", padding: "8px 11px",
                                borderRadius: 8, color: c.darkBrown }}>
                                <div style={{ fontSize: 10, fontWeight: 900,
                                  textTransform: "uppercase" }}>
                                  {isMarket ? "Pickup date" : "Delivery date"}
                                </div>
                                <strong style={{ display: "block", marginTop: 3,
                                  fontSize: 14 }}>{fullDate}</strong>
                              </div>
                            </div>
                            <div style={{ marginTop: 12, display: "grid",
                              gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
                              <div>
                                <div className="eyebrow" style={{ fontSize: 10 }}>
                                  {isMarket ? "Pickup location" : "Delivery address"}
                                </div>
                                <div style={{ fontSize: 13.5, color: c.darkBrown,
                                  fontWeight: 650, lineHeight: 1.55, marginTop: 4,
                                  whiteSpace: "pre-wrap" }}>
                                  {location || "Address not recorded · review before fulfillment"}
                                </div>
                                <div style={{ fontSize: 12, color: c.brown,
                                  marginTop: 5 }}>
                                  {fulfillmentWindowForOrder(order)}
                                </div>
                              </div>
                              <div>
                                <div className="eyebrow" style={{ fontSize: 10 }}>
                                  Items and jar sizes
                                </div>
                                <div style={{ marginTop: 4, fontSize: 13.5,
                                  lineHeight: 1.6, color: c.darkBrown }}>
                                  {order.isHoneyClub ? (
                                    <>
                                      <strong>{order.planName}</strong>
                                      <div>{order.planContents}</div>
                                      {String(order.planContents).toLowerCase().includes("mixed sizes") && (
                                        <div style={{ fontSize: 12, color: c.brown }}>
                                          Specific jar sizes are not recorded in the subscription plan.
                                        </div>
                                      )}
                                    </>
                                  ) : (order.order_items || []).length ? (
                                    (order.order_items || []).map((item) => (
                                      <div key={item.id}>
                                        <strong>{item.qty} × {item.size_label || "Size not recorded"}</strong>
                                        {" · "}{item.type === "spun" ? "Spun" : "Regular"}
                                        {" · "}{item.flavor_name}
                                      </div>
                                    ))
                                  ) : (
                                    <div>Item details not recorded · review this order</div>
                                  )}
                                </div>
                              </div>
                            </div>
                            {order.notes && (
                              <div style={{ fontSize: 12, marginTop: 12, padding: 10,
                                lineHeight: 1.6, background: "#F8F3E9",
                                borderRadius: 7, color: c.brown }}>
                                <strong>Preferences / delivery notes:</strong> {order.notes}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                  {openShippingOrders.length > 0 && (
                    <p style={{ margin: "12px 0 0", color: c.brown, fontSize: 12 }}>
                      {openShippingOrders.length} open shipping order(s) have no future delivery date.
                      They remain visible in the main Fulfillment Queue as Ship ASAP.
                    </p>
                  )}
                </section>
              )}

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(2,minmax(0,1fr))",
                  gap: 8,
                  marginTop: 12,
                }}
              >
                <button
                  type="button"
                  className="btn solid"
                  style={{
                    padding: 12,
                    fontSize: 13,
                  }}
                  onClick={printFulfillmentSheet}
                >
                  Print / Save PDF
                </button>

                <button
                  type="button"
                  className="btn"
                  style={{
                    padding: 12,
                    fontSize: 13,
                  }}
                  onClick={exportFulfillmentCsv}
                >
                  Export CSV
                </button>
              </div>
            </section>

            <div style={{ marginBottom: 32 }}>
              {visibleFulfillmentQueue.length === 0 && (
                <div
                  className="card"
                  style={{
                    padding: 28,
                    textAlign: "center",
                    color: c.tan,
                    fontSize: 14,
                  }}
                >
                  <div
                    className="display"
                    style={{
                      fontSize: 30,
                      color: c.darkBrown,
                    }}
                  >
                    {fulfillmentFocus
                      ? "NO MATCHING ORDERS" : "YOU'RE CAUGHT UP"}
                  </div>
                  <div style={{ marginTop: 6 }}>
                    {fulfillmentFocus
                      ? `No ${fulfillmentFocus.toLowerCase()} items are in this queue right now.`
                      : "No orders or Honey Club boxes need fulfillment or review right now."}
                  </div>
                </div>
              )}

              {visibleFulfillmentQueue.map((order) => {
                const status =
                  fulfillmentStatusForOrder(order);
                const location =
                  fulfillmentLocationForOrder(order);
                const placedAt = order.placed_at
                  ? new Date(
                      order.placed_at
                    ).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })
                  : "";

                return (
                  <article
                    key={order.id}
                    className="card"
                    style={{
                      padding: 15,
                      marginBottom: 10,
                      borderWidth: 2,
                      borderColor: status.border,
                      background: "#FFF",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 10,
                        flexWrap: "wrap",
                      }}
                    >
                      <div
                        style={{
                          flex: "1 1 220px",
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            display: "inline-flex",
                            padding: "5px 8px",
                            border: `1px solid ${status.border}`,
                            borderRadius: 999,
                            background: status.background,
                            color: status.color,
                            fontSize: 11,
                            fontWeight: 950,
                            letterSpacing: ".05em",
                          }}
                        >
                          {status.label}
                        </div>

                        {order.isHoneyClub && (
                          <div style={{ fontSize: 10, fontWeight: 900, marginTop: 6,
                            letterSpacing: ".08em", color: c.brown }}>
                            HONEY CLUB · {order.cadence === "2mo" ? "EVERY TWO MONTHS" : "MONTHLY"}
                          </div>
                        )}
                        <div
                          style={{
                            display: "flex",
                            alignItems: "baseline",
                            gap: 8,
                            flexWrap: "wrap",
                            marginTop: 8,
                          }}
                        >
                          <span
                            className="num"
                            style={{
                              fontSize: 27,
                              color: c.darkBrown,
                            }}
                          >
                            #{order.order_no}
                          </span>
                          <strong
                            style={{
                              fontSize: 15,
                              color: c.darkBrown,
                            }}
                          >
                            {order.name}
                          </strong>
                        </div>
                      </div>

                      <div
                        style={{
                          flex: "0 0 auto",
                          textAlign: "right",
                        }}
                      >
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 900,
                            letterSpacing: ".05em",
                            textTransform: "uppercase",
                            color: c.tan,
                          }}
                        >
                          {fulfillmentMethodLabel(order)}
                        </div>
                        <div
                          style={{
                            marginTop: 3,
                            fontSize: 15,
                            fontWeight: 900,
                            color: c.darkBrown,
                          }}
                        >
                          {fulfillmentWindowForOrder(order)}
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(2,minmax(0,1fr))",
                        gap: 10,
                        marginTop: 13,
                        padding: 12,
                        borderRadius: 10,
                        background: "#FBF8F2",
                      }}
                    >
                      <div>
                        <div
                          className="eyebrow"
                          style={{ fontSize: 10 }}
                        >
                          Where
                        </div>
                        <div
                          style={{
                            marginTop: 3,
                            fontSize: 13,
                            lineHeight: 1.45,
                            color: c.darkBrown,
                          }}
                        >
                          {location ||
                            "No location listed"}
                        </div>
                      </div>

                      <div>
                        <div
                          className="eyebrow"
                          style={{ fontSize: 10 }}
                        >
                          Contact
                        </div>
                        <div
                          style={{
                            marginTop: 3,
                            fontSize: 12.5,
                            lineHeight: 1.45,
                            color: c.darkBrown,
                          }}
                        >
                          <div>{order.phone}</div>
                          <div>{order.email}</div>
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        marginTop: 12,
                        paddingTop: 11,
                        borderTop: "1px solid #E7DCC9",
                      }}
                    >
                      <div
                        className="eyebrow"
                        style={{ marginBottom: 6 }}
                      >
                        {order.isHoneyClub ? "Prepare Honey Club box" : "Fill this order"}
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gap: 4,
                          fontSize: 13.5,
                          lineHeight: 1.45,
                          color: c.darkBrown,
                        }}
                      >
                        {order.isHoneyClub ? (
                          <div>
                            <strong>{order.planName}</strong>
                            <div>{order.planContents}</div>
                            {order.jarCount === 0 && (
                              <em>Verify jar quantity in Honey Club.</em>
                            )}
                          </div>
                        ) : (
                          (order.order_items || []).map((item) => (
                            <div key={item.id}>
                              <strong>
                                {item.qty}×
                              </strong>{" "}
                              {item.item_kind === "hive_sponsorship" ? `Annual Hive Sponsorship — ${item.flavor_name}` : <>{item.size_label}{" "}
                              <strong>{item.type === "spun" ? "Spun" : "Regular"}</strong>{" "}— {item.flavor_name}</>}
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {order.isHoneyClub && order.needsReview && (
                      <div style={{ padding: 10, marginTop: 10, borderRadius: 8,
                        background: "#FFF0DD", color: "#784B00", fontSize: 12.5 }}>
                        <strong>Review required:</strong> {order.reviewReason}
                      </div>
                    )}

                    {order.notes && (
                      <div
                        style={{
                          marginTop: 10,
                          padding: "9px 10px",
                          borderRadius: 8,
                          background: "#FFF9DE",
                          color: "#5E4500",
                          fontSize: 12.5,
                          lineHeight: 1.5,
                        }}
                      >
                        <strong>Notes:</strong>{" "}
                        {order.notes}
                      </div>
                    )}

                    <AdminFulfillmentTimeline order={order}
                      readOnlyPreview={fulfillmentPreviewReadOnly} onCompleted={pull} />

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        flexWrap: "wrap",
                        marginTop: 12,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 11.5,
                          color: c.tan,
                        }}
                      >
                        {placedAt
                          ? `Placed ${placedAt}`
                          : ""}
                      </div>

                      <button
                        type="button"
                        className="btn"
                        style={{
                          padding: "9px 12px",
                          fontSize: 12.5,
                        }}
                        disabled={fulfillmentPreviewReadOnly || (!order.isHoneyClub && order.method !== "market")}
                        onClick={() => {
                          if (order.isHoneyClub) {
                            setAdminTab("subscriptions");
                            return;
                          }
                          // Existing market-pickup action; shipping and local delivery
                          // remain editable in All Orders exactly as on current main.
                          if (order.method === "market") guard(() => api.setOrderStatus(order.id, "done"));
                        }}
                      >
                        {order.isHoneyClub
                          ? "Review in Honey Club"
                          : order.method === "market"
                            ? "Mark picked up"
                            : "Manage in All Orders"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {adminTab === "shippingLabels" && <AdminShippingLabels orders={orders} />}
        {adminTab === "newsletter" && <AdminNewsletterStudio />}

        {adminTab === "customerAccounts" && <AdminCustomerAccounts />}
        {adminTab === "pastCustomers" && <AdminPastCustomers readOnly={fulfillmentPreviewReadOnly} />}

        {adminTab === "orders" && (
          <>
            <div className="eyebrow" style={{ marginBottom: 8 }}>
              Orders · {openCount} active · {standardPendingPaymentOrders.length} payment pending
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8, marginBottom: 10 }}>
              <button className={`btn ${orderView === "active" ? "on" : ""}`}
                style={{ padding: 10, fontSize: 13 }}
                onClick={() => { setOrderView("active"); setQ(""); }}>
                Active · {standardActiveOrders.length}
              </button>
              <button className={`btn ${orderView === "pending" ? "on" : ""}`}
                style={{ padding: 10, fontSize: 13 }}
                onClick={() => { setOrderView("pending"); setQ(""); }}>
                Payment Pending · {standardPendingPaymentOrders.length}
              </button>
              <button className={`btn ${orderView === "archived" ? "on" : ""}`}
                style={{ padding: 10, fontSize: 13 }}
                onClick={() => { setOrderView("archived"); setQ(""); }}>
                Archived · {standardArchivedOrders.length}
              </button>
            </div>

            <button className="btn" style={{ marginBottom: 10 }} onClick={() => { setAdminTab("pastCustomers"); setQ(""); }}>Past Customers · View and Export</button>
            <input placeholder="Order # or name" value={q} onChange={(e) => setQ(e.target.value)} />

            <div style={{ marginTop: 10, marginBottom: 32 }}>
              {shownOrders.length === 0 && (
                <div className="card" style={{ padding: 20, textAlign: "center", color: c.tan, fontSize: 14 }}>
                  {q
                    ? "Nothing matches."
                    : orderView === "archived"
                      ? "No archived orders."
                      : orderView === "pending"
                        ? "No orders are waiting for payment."
                        : "No active orders."}
                </div>
              )}
              {shownOrders.map((o) => {
                const done = o.status === "done", cx = o.status === "cancelled", ns = o.status === "noshow";
                const paymentPending = isPaymentPending(o);
                return (
                  <div key={o.id} className="card" style={{ padding: 13, marginBottom: 8, opacity: cx ? .5 : 1,
                    borderColor: cx ? "#E2D6C4" : paymentPending ? "#D28A00" : ns ? c.red : done ? c.tan : c.amber,
                    background: paymentPending ? "#FFFBF0" : done ? "#FBF7F1" : "#FFF" }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 9 }}>
                      <span className="num" style={{ fontSize: 26, color: cx ? c.tan : c.darkBrown,
                        textDecoration: cx ? "line-through" : "none" }}>#{o.order_no}</span>
                      {paymentPending && (
                        <span style={{
                          padding: "5px 8px",
                          border: "1px solid #D28A00",
                          borderRadius: 999,
                          background: "#FFF2B8",
                          color: "#6A4300",
                          fontSize: 12.5,
                          fontWeight: 900,
                          whiteSpace: "nowrap",
                        }}>
                          PAYMENT PENDING
                        </span>
                      )}
                      {orderChanges(o).length > 0 && (
                        <span style={{
                          padding: "5px 8px",
                          border: "1px solid #D28A00",
                          borderRadius: 999,
                          background: "#FFF2B8",
                          color: "#6A4300",
                          fontSize: 12.5,
                          fontWeight: 900,
                          whiteSpace: "nowrap",
                        }}>
                          CHANGED · {orderChanges(o).length}
                        </span>
                      )}
                      <span style={{ fontWeight: 600, fontSize: 14.5, flex: 1, minWidth: 0 }}>{o.name}</span>
                      <span className="num" style={{ fontSize: 19, color: c.brown }}>{money(o.total_cents / 100)}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: c.brown, marginTop: 4 }}>
                      {o.order_items?.length && o.order_items.every(item => item.item_kind === "hive_sponsorship") ? "Hive Sponsorship (no shipping)" : o.method === "market" ? "Pickup" : o.method === "ship" ? "Shipping" : "Delivery"}
                      {o.delivery_day && ` · ${fmt(parseDay(o.delivery_day))}`}
                    </div>
                    <div style={{ fontSize: 12.5, color: c.tan }}>{o.phone} · {o.email}</div>
                    {o.address && <div style={{ fontSize: 12.5, color: c.tan }}>{o.address}</div>}
                    {(o.city || o.zip) && (
                      <div style={{ fontSize: 12.5, color: c.tan }}>
                        <strong>City / ZIP:</strong>{" "}
                        {o.city && o.zip ? `${o.city}, MI ${o.zip}` : o.city || o.zip}
                      </div>
                    )}
                    <div style={{ fontSize: 13, marginTop: 8, lineHeight: 1.55 }}>
                      {o.order_items?.map((it) => (
                        <div key={it.id}>{it.item_kind === "hive_sponsorship" ? `${it.qty}× Annual Hive Sponsorship — ${it.flavor_name}` : <>{it.qty}× {it.size_label} <strong>{it.type === "spun" ? "Spun" : "Regular"}</strong> — {it.flavor_name}</>}</div>
                      ))}
                    </div>

                    {orderChanges(o).length > 0 && (
                      <div style={{
                        marginTop: 10,
                        padding: "11px 12px",
                        border: "1px solid #E2B62F",
                        borderRadius: 10,
                        background: "#FFF9DE",
                      }}>
                        <div style={{
                          color: "#6A4300",
                          fontSize: 13,
                          fontWeight: 900,
                          letterSpacing: ".06em",
                          textTransform: "uppercase",
                        }}>
                          Customer order changes
                        </div>

                        {orderChanges(o).map((change) => (
                          <div key={change.id} style={{
                            marginTop: 8,
                            paddingTop: 8,
                            borderTop: "1px solid #F0D77E",
                            color: "#4A3313",
                            fontSize: 14,
                            lineHeight: 1.55,
                          }}>
                            <div>
                              <strong>{change.old_flavor_name}</strong>
                              {" → "}
                              <strong>{change.new_flavor_name}</strong>
                            </div>
                            <div style={{ color: "#6F6258", fontSize: 13.5 }}>
                              {change.qty}× {change.size_label} {change.type === "spun" ? "Spun" : "Regular"}
                              {" · "}
                              Changed {changedAt(change.changed_at)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {o.notes && <div style={{ fontSize: 12.5, marginTop: 6, padding: "7px 9px", background: "#FBF7F1", borderRadius: 5 }}>{o.notes}</div>}

                    {/* Preserve the proven existing notification workflow. The
                        copy-only recovered timeline must not replace it. */}
                    {(o.method === "delivery" || o.method === "ship") && !cx && !fulfillmentPreviewReadOnly && (
                      <AdminOrderDeliveryButton order={o} />
                    )}
                    {!cx && <AdminFulfillmentTimeline order={o}
                      readOnlyPreview={fulfillmentPreviewReadOnly} onCompleted={pull} />}

                    {paymentPending && (
                      <div style={{
                        marginTop: 10,
                        padding: "10px 11px",
                        border: "1px solid #E2B62F",
                        borderRadius: 8,
                        background: "#FFF9DE",
                        color: "#6A4300",
                        fontSize: 13,
                        fontWeight: 750,
                        lineHeight: 1.5,
                      }}>
                        <div>
                          Do not prepare this order yet. It will move to Active after Square confirms payment.
                        </div>
                        <button
                          type="button"
                          className="btn"
                          style={{
                            width: "100%",
                            marginTop: 9,
                            padding: "9px 12px",
                            fontSize: 13.5,
                            fontWeight: 850,
                            borderColor: "#D8A800",
                          }}
                          onClick={() => checkOrderSquareStatus(o)}
                        >
                          Check Square Status
                        </button>
                      </div>
                    )}

                    {orderView === "pending" && paymentPending && <AdminPaymentNudge order={o} />}

                    {orderView === "active" ? (
                      <div style={{ marginTop: 10 }}>
                        {!cx && (
                          <div style={{ display: "flex", gap: 6 }}>
                            <button className={`btn ${done ? "on" : ""}`}
                              disabled={fulfillmentPreviewReadOnly}
                              title={fulfillmentPreviewReadOnly ? "Local preview is read only." : undefined}
                              style={{ flex: 1, padding: 8, fontSize: 12.5 }}
                              onClick={() => {
                                if (fulfillmentPreviewReadOnly) return;
                                // Maintain the current GitHub main order-status workflow.
                                // Shipping does NOT automatically archive on this button.
                                guard(() => api.setOrderStatus(o.id, done ? "open" : "done"));
                              }}>
                              {done ? "Handed over ✓" : o.method === "market" ? "Mark picked up" : o.method === "ship" ? "Mark shipped" : "Mark delivered"}
                            </button>
                            {o.method === "market" && !done && !ns && (
                              <button className="btn" style={{ padding: "8px 12px", fontSize: 12.5 }}
                                onClick={() => guard(() => api.setOrderStatus(o.id, "noshow"))}>No-show</button>
                            )}
                          </div>
                        )}
                        <button className="btn ghost" style={{ width: "100%", padding: "9px 12px", marginTop: 7, fontSize: 12.5 }}
                          onClick={() => confirm(`Archive order #${o.order_no}?`) && guard(() => api.archiveOrder(o.id))}>
                          Archive order
                        </button>
                      </div>
                    ) : orderView === "pending" ? (
                      <div style={{ marginTop: 10 }}>
                        <button className="btn ghost" style={{ width: "100%", padding: "9px 12px", fontSize: 12.5 }}
                          onClick={() => confirm(`Archive payment-pending order #${o.order_no}?`) &&
                            guard(() => api.archiveOrder(o.id))}>
                          Archive order
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: "grid", gridTemplateColumns: o.paid ? "1fr" : "1fr 1fr", gap: 7, marginTop: 10 }}>
                        <button className="btn" style={{ padding: "9px 12px", fontSize: 12.5 }}
                          onClick={() => guard(() => api.restoreOrder(o.id))}>Restore</button>
                        {!o.paid && (
                          <button className="btn danger" style={{ padding: "9px 12px", fontSize: 12.5 }}
                            onClick={() => confirm(`Permanently delete order #${o.order_no}?`) &&
                              guard(() => api.deleteArchivedOrder(o.id))}>
                            Delete permanently
                          </button>
                        )}
                        {o.paid && <div style={{ fontSize: 11.5, color: c.brown, textAlign: "center" }}>
                          Paid orders remain archived for your records.
                        </div>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {adminTab === "marketPickups" && (
          <>
            <div className="eyebrow" style={{ marginBottom: 8 }}>
              Market Pickups · {marketReadyCount} awaiting pickup · {marketPaymentPendingCount} payment pending
            </div>
            <input placeholder="Order #, customer, or market" value={q} onChange={(e) => setQ(e.target.value)} />

            <div style={{ marginTop: 10, marginBottom: 32 }}>
              {shownMarketPickups.length === 0 && (
                <div className="card" style={{ padding: 20, textAlign: "center", color: c.tan, fontSize: 14 }}>
                  {q ? "Nothing matches." : "No active market pickup orders."}
                </div>
              )}

              {shownMarketPickups.map((o) => {
                const pickedUp = o.status === "done";
                const cancelled = o.status === "cancelled";
                const paymentPending = isPaymentPending(o);
                const missed = Number(o.no_show_count || 0);
                const marketName = o.market_dates?.venues?.name || "Market pickup";
                const marketDay = o.market_dates?.day ? fmt(parseDay(o.market_dates.day)) : "Date unavailable";

                return (
                  <div key={o.id} className="card nf-market-pickup-card" style={{
                    padding: 16, marginBottom: 10, opacity: cancelled ? .52 : 1,
                    borderColor: paymentPending ? "#D28A00" : missed >= 2 ? c.red : pickedUp ? "#7D9A68" : "#4F91C6",
                    background: paymentPending ? "#FFFBF0" : "#FFF",
                  }}>
                    <div className="nf-market-pickup-banner">
                      {paymentPending ? "PAYMENT PENDING" : "MARKET PICKUP"}
                    </div>

                    <div style={{ display: "flex", alignItems: "baseline", gap: 9, marginTop: 10, flexWrap: "wrap" }}>
                      <span className="num" style={{ fontSize: 28, color: c.darkBrown }}>#{o.order_no}</span>
                      {orderChanges(o).length > 0 && (
                        <span style={{
                          padding: "5px 8px",
                          border: "1px solid #D28A00",
                          borderRadius: 999,
                          background: "#FFF2B8",
                          color: "#6A4300",
                          fontSize: 12.5,
                          fontWeight: 900,
                          whiteSpace: "nowrap",
                        }}>
                          CHANGED · {orderChanges(o).length}
                        </span>
                      )}
                      <span style={{ fontWeight: 750, fontSize: 15, flex: 1, minWidth: 160 }}>{o.name}</span>
                      <span className="num" style={{ fontSize: 20, color: c.brown }}>{money(o.total_cents / 100)}</span>
                    </div>

                    <div className="nf-market-location">
                      <strong>{marketName}</strong>
                      <span>{marketDay}{(o.market_dates?.hours || o.market_dates?.venues?.hours) ? ` · ${o.market_dates?.hours || o.market_dates?.venues?.hours}` : ""}</span>
                    </div>

                    <div style={{ fontSize: 12.5, color: c.tan, marginTop: 7 }}>{o.phone} · {o.email}</div>

                    <div style={{ fontSize: 13, marginTop: 10, lineHeight: 1.55 }}>
                      {o.order_items?.map((item) => (
                        <div key={item.id}>
                          {item.item_kind === "hive_sponsorship" ? `${item.qty}× Annual Hive Sponsorship — ${item.flavor_name}` : <>{item.qty}× {item.size_label} <strong>{item.type === "spun" ? "Spun" : "Regular"}</strong> — {item.flavor_name}</>}
                        </div>
                      ))}
                    </div>

                    {orderChanges(o).length > 0 && (
                      <div style={{
                        marginTop: 10,
                        padding: "12px 13px",
                        border: "1px solid #E2B62F",
                        borderRadius: 10,
                        background: "#FFF9DE",
                      }}>
                        <div style={{
                          color: "#6A4300",
                          fontSize: 13,
                          fontWeight: 900,
                          letterSpacing: ".06em",
                          textTransform: "uppercase",
                        }}>
                          Customer order changes
                        </div>

                        {orderChanges(o).map((change) => (
                          <div key={change.id} style={{
                            marginTop: 8,
                            paddingTop: 8,
                            borderTop: "1px solid #F0D77E",
                            color: "#4A3313",
                            fontSize: 14,
                            lineHeight: 1.55,
                          }}>
                            <div>
                              <strong>{change.old_flavor_name}</strong>
                              {" → "}
                              <strong>{change.new_flavor_name}</strong>
                            </div>
                            <div style={{ color: "#6F6258", fontSize: 13.5 }}>
                              {change.qty}× {change.size_label} {change.type === "spun" ? "Spun" : "Regular"}
                              {" · "}
                              Changed {changedAt(change.changed_at)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <AdminFulfillmentTimeline order={o}
                      readOnlyPreview={fulfillmentPreviewReadOnly} onCompleted={pull} />

                    {paymentPending && (
                      <div style={{
                        marginTop: 10,
                        padding: "10px 11px",
                        border: "1px solid #E2B62F",
                        borderRadius: 8,
                        background: "#FFF9DE",
                        color: "#6A4300",
                        fontSize: 13,
                        fontWeight: 750,
                        lineHeight: 1.5,
                      }}>
                        <div>
                          Do not prepare this pickup yet. It will be ready after Square confirms payment.
                        </div>
                        <button
                          type="button"
                          className="btn"
                          style={{
                            width: "100%",
                            marginTop: 9,
                            padding: "9px 12px",
                            fontSize: 13.5,
                            fontWeight: 850,
                            borderColor: "#D8A800",
                          }}
                          onClick={() => checkOrderSquareStatus(o)}
                        >
                          Check Square Status
                        </button>
                      </div>
                    )}

                    {paymentPending && <AdminPaymentNudge order={o} />}
                    <div className={`nf-noshow-status ${missed >= 2 ? "final" : missed === 1 ? "warning" : ""}`}>
                      {missed === 0 && "No missed pickups"}
                      {missed === 1 && "First pickup missed · Order remains reserved"}
                      {missed >= 2 && "Second pickup missed · Inventory returned"}
                    </div>

                    {!cancelled && !pickedUp && !paymentPending && (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7, marginTop: 11 }}>
                        <button className="btn on" style={{ padding: "10px 9px", fontSize: 12.5 }}
                          onClick={() => confirm(`Mark order #${o.order_no} as picked up?`) &&
                            guard(() => api.marketOrderAction(o.id, "picked_up"))}>
                          Mark picked up
                        </button>
                        <button className="btn" disabled={missed >= 2}
                          style={{ padding: "10px 9px", fontSize: 12.5, borderColor: missed ? c.red : undefined }}
                          onClick={() => {
                            const wording = missed === 0
                              ? `Mark the first missed pickup for order #${o.order_no}? The customer will receive an email.`
                              : `Mark the second missed pickup for order #${o.order_no}? The customer will receive the final email and the honey will return to inventory.`;
                            if (confirm(wording)) guard(() => api.marketOrderAction(o.id, "no_show"));
                          }}>
                          {missed === 0 ? "First no-show" : missed === 1 ? "Second no-show" : "No-show complete"}
                        </button>
                      </div>
                    )}

                    {pickedUp && (
                      <div style={{ marginTop: 11, padding: 10, borderRadius: 10, background: "#EEF6E9", color: "#49633A", fontWeight: 750, textAlign: "center", fontSize: 13 }}>
                        Picked up ✓
                      </div>
                    )}

                    <button className="btn ghost" style={{ width: "100%", padding: "9px 12px", marginTop: 7, fontSize: 12.5 }}
                      onClick={() => confirm(`Archive order #${o.order_no}?`) && guard(() => api.archiveOrder(o.id))}>
                      Archive order
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {adminTab === "homepage" && (
          <>
            <div className="eyebrow" style={{ marginBottom: 6 }}>
              Homepage Hero Image
            </div>

            <p
              style={{
                fontSize: 13,
                color: c.brown,
                margin: "0 0 14px",
                lineHeight: 1.6,
              }}
            >
              Replace the honey jars displayed beside the homepage headline.
              The original image remains available as a safe fallback.
            </p>

            <div className="card nf-admin-hero-editor">
              <div className="nf-admin-hero-preview">
                <img
                  src={heroImageDraft || HERO_IMAGE}
                  alt="Homepage hero preview"
                />
              </div>

              <div className="nf-admin-hero-controls">
                <label className="nf-admin-top-pick-upload">
                  <span>Upload replacement image</span>

                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={heroImageUploading}
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;

                      try {
                        setHeroImageUploading(true);

                        const imageUrl =
                          await api.uploadHomepageHeroImage(file);

                        setHeroImageDraft(imageUrl);
                        setHeroImageSaveState("unsaved");
                        setErr(null);
                      } catch (error) {
                        setErr(error.message);
                        setHeroImageSaveState("error");
                      } finally {
                        setHeroImageUploading(false);
                        event.target.value = "";
                      }
                    }}
                  />

                  <small>
                    {heroImageUploading
                      ? "Uploading…"
                      : "PNG, JPG, or WebP. A transparent product image works best."}
                  </small>
                </label>

                <p className="nf-admin-hero-guidance">
                  The preview shows the image that will appear on the
                  homepage. Uploading alone does not publish the change;
                  select Save Homepage Image when ready.
                </p>

                <div className="nf-admin-hero-actions">
                  {heroImageDraft && (
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={
                        heroImageUploading ||
                        heroImageSaveState === "saving"
                      }
                      onClick={() => {
                        setHeroImageDraft("");
                        setHeroImageSaveState("unsaved");
                      }}
                    >
                      Use Original Image
                    </button>
                  )}

                  <button
                    type="button"
                    className={`btn solid ${
                      heroImageSaveState === "saved"
                        ? "nf-admin-top-picks-saved"
                        : ""
                    }`}
                    disabled={
                      heroImageUploading ||
                      heroImageSaveState === "saving"
                    }
                    onClick={saveHomepageHeroImage}
                  >
                    {heroImageSaveState === "saving"
                      ? "Saving..."
                      : heroImageSaveState === "saved"
                        ? "Saved ✓"
                        : "Save Homepage Image"}
                  </button>
                </div>

                {heroImageSaveState === "unsaved" && (
                  <div
                    className="nf-admin-save-status unsaved"
                    role="status"
                  >
                    You have an unsaved homepage-image change.
                  </div>
                )}

                {heroImageSaveState === "saved" && (
                  <div
                    className="nf-admin-save-status saved"
                    role="status"
                  >
                    The homepage image was saved successfully.
                  </div>
                )}

                {heroImageSaveState === "error" && (
                  <div
                    className="nf-admin-spun-blocked-help"
                    role="alert"
                  >
                    The homepage image could not be saved. Review the
                    error above and try again.
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {adminTab === "topPicks" && (
          <>
            <div className="eyebrow" style={{ marginBottom: 6 }}>Storefront Top Picks</div>
            <p style={{ fontSize: 13, color: c.brown, margin: "0 0 14px", lineHeight: 1.6 }}>
              Choose the flavors, promotional wording, images, and display order shown in the homepage Top Picks section.
            </p>

            <div className="nf-admin-top-picks-list">
              {topPickDrafts.map((pick, index) => {
                const flavor = cat.flavors.find((item) => item.id === pick.flavor_id);
                const preview = pick.image_url || (flavor ? flavorImage(flavor) : "");

                return (
                  <div
                    key={`${pick.flavor_id || "empty"}-${index}`}
                    className={`card nf-admin-top-pick-card ${
                      index === 0 && pick.limited === true
                        ? "limited"
                        : ""
                    }`}
                  >
                    <div className="nf-admin-top-pick-order">
                      <span className="num">#{index + 1}</span>

                      {index === 0 && (
                        <span className="nf-admin-limited-position">
                          Limited position
                        </span>
                      )}

                      <div>
                        <button className="btn ghost" disabled={index === 0}
                          onClick={() => moveTopPick(index, -1)} aria-label="Move Top Pick up">↑</button>
                        <button className="btn ghost" disabled={index === topPickDrafts.length - 1}
                          onClick={() => moveTopPick(index, 1)} aria-label="Move Top Pick down">↓</button>
                      </div>
                    </div>

                    <div className="nf-admin-top-pick-preview">
                      {preview ? (
                        <img src={preview} alt={flavor ? `${flavor.name} Top Pick` : "Top Pick preview"} />
                      ) : (
                        <span>No image</span>
                      )}
                    </div>

                    <div className="nf-admin-top-pick-fields">
                      <label>
                        <span>Flavor</span>
                        <select value={pick.flavor_id || ""}
                          onChange={(e) => updateTopPick(index, { flavor_id: e.target.value || null })}>
                          <option value="">Choose a flavor</option>
                          {cat.flavors.filter((f) => f.active !== false).map((f) => (
                            <option key={f.id} value={f.id}>{f.name}</option>
                          ))}
                        </select>
                      </label>

                      <label>
                        <span>Promotional line</span>
                        <input
                          value={pick.tagline || ""}
                          maxLength={60}
                          placeholder="Customer favorite"
                          onChange={(event) =>
                            updateTopPick(index, {
                              tagline: event.target.value,
                            })
                          }
                        />
                      </label>

                      {index === 0 && (
                        <section className="nf-admin-limited-editor">
                          <label className="nf-admin-top-pick-toggle">
                            <input
                              type="checkbox"
                              checked={pick.limited === true}
                              onChange={(event) =>
                                updateTopPick(index, {
                                  limited: event.target.checked,
                                })
                              }
                            />
                            <span>
                              Make Top Pick #1 a limited offer
                            </span>
                          </label>

                          {pick.limited === true && (
                            <>
                              <div className="nf-admin-limited-grid">
                                <div className="nf-admin-limited-stock-intro">
                                  <strong>
                                    Live inventory
                                  </strong>
                                  <span>
                                    Sold Out banners and countdowns now
                                    follow the selected flavor’s real
                                    inventory.
                                  </span>
                                </div>

                                <label>
                                  <span>Limited badge</span>
                                  <input
                                    value={
                                      pick.limited_label ||
                                      "Limited Release"
                                    }
                                    maxLength={36}
                                    placeholder="Limited Release"
                                    onChange={(event) =>
                                      updateTopPick(index, {
                                        limited_label:
                                          event.target.value,
                                      })
                                    }
                                  />
                                </label>
                              </div>

                              <label>
                                <span>Limited-offer message</span>
                                <textarea
                                  rows={3}
                                  maxLength={140}
                                  value={
                                    pick.limited_message ||
                                    ""
                                  }
                                  placeholder="Small batch. Once it’s gone, it’s gone."
                                  onChange={(event) =>
                                    updateTopPick(index, {
                                      limited_message:
                                        event.target.value,
                                    })
                                  }
                                />
                              </label>

                              {flavor && (
                                <section className="nf-admin-limited-live-stock">
                                  <div className="nf-admin-limited-live-stock-heading">
                                    <strong>
                                      Special inventory by size
                                    </strong>
                                    <span>
                                      Orders reduce these quantities automatically.
                                    </span>
                                  </div>

                                  {TYPES.map((type) => {
                                    const spunLocked =
                                      type.id === "spun" &&
                                      !spunEnabledDraft;

                                    return (
                                      <div
                                        className="nf-admin-limited-stock-type"
                                        key={type.id}
                                      >
                                        <div className="nf-admin-limited-stock-type-label">
                                          {type.name}
                                          {spunLocked
                                            ? " · storefront unavailable"
                                            : ""}
                                        </div>

                                        <div className="nf-admin-limited-stock-grid">
                                          {cat.sizes.filter((size) => !BULK_SIZE_IDS.has(size.id) || (type.id === "regular" && isAllowedBulkFlavor(size.id, flavor.name))).map((size) => {
                                            const count =
                                              api.stockCount(
                                                flavor,
                                                size.id,
                                                type.id
                                              );

                                            return (
                                              <label
                                                key={`${flavor.id}-${type.id}-${size.id}`}
                                              >
                                                <span>
                                                  {size.label}
                                                </span>
                                                <input
                                                  type="number"
                                                  min="0"
                                                  step="1"
                                                  defaultValue={count}
                                                  placeholder="0"
                                                  disabled={spunLocked}
                                                  aria-label={`${flavor.name} ${size.label} ${type.name} special inventory`}
                                                  onBlur={(event) => {
                                                    if (spunLocked) return;

                                                    guard(() =>
                                                      api.setStockCount(
                                                        flavor.id,
                                                        size.id,
                                                        type.id,
                                                        event.target.value
                                                      )
                                                    );
                                                  }}
                                                />
                                              </label>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    );
                                  })}

                                  <small>
                                    These are the same quantities used by
                                    the regular flavor cards and protected
                                    during checkout.
                                  </small>
                                </section>
                              )}

                              <div className="nf-admin-limited-preview available">
                                <strong>
                                  {pick.limited_label ||
                                    "Limited Release"}
                                </strong>

                                <span>
                                  {flavor
                                    ? "Live inventory connected. The storefront countdown changes with the shopper’s selected size and texture."
                                    : "Choose a flavor above to connect its live inventory."}
                                </span>
                              </div>
                            </>
                          )}
                        </section>
                      )}

                      <label className="nf-admin-top-pick-upload">
                        <span>Custom image</span>
                        <input type="file" accept="image/png,image/jpeg,image/webp"
                          disabled={topPickUploading === index}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              setTopPickUploading(index);
                              const imageUrl = await api.uploadTopPickImage(file);
                              updateTopPick(index, { image_url: imageUrl });
                              setErr(null);
                            } catch (error) {
                              setErr(error.message);
                            } finally {
                              setTopPickUploading(null);
                              e.target.value = "";
                            }
                          }} />
                        <small>{topPickUploading === index ? "Uploading…" : "Leave empty to use the flavor’s normal image."}</small>
                      </label>

                      <label className="nf-admin-top-pick-toggle">
                        <input type="checkbox" checked={pick.active !== false}
                          onChange={(e) => updateTopPick(index, { active: e.target.checked })} />
                        <span>Show this Top Pick</span>
                      </label>

                      <div className="nf-admin-top-pick-actions">
                        {pick.image_url && (
                          <button className="btn ghost"
                            onClick={() => updateTopPick(index, { image_url: "" })}>
                            Use flavor image
                          </button>
                        )}
                        <button className="btn danger"
                          onClick={() => {
                            setTopPickSaveState("unsaved");
                            setTopPickDrafts((current) =>
                              current.filter((_, i) => i !== index)
                            );
                          }}>
                          Remove slot
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="nf-admin-top-pick-footer">
              <button className="btn" disabled={topPickDrafts.length >= 8} onClick={addTopPickSlot}>
                Add Top Pick
              </button>
              <button
                type="button"
                className={`btn solid ${
                  topPickSaveState === "saved"
                    ? "nf-admin-top-picks-saved"
                    : ""
                }`}
                disabled={topPickSaveState === "saving"}
                onClick={saveTopPicks}
              >
                {topPickSaveState === "saving"
                  ? "Saving..."
                  : topPickSaveState === "saved"
                    ? "Saved ✓"
                    : "Save Top Picks"}
              </button>
            </div>

            {topPickSaveState === "unsaved" && (
              <div
                className="nf-admin-save-status unsaved"
                role="status"
                style={{ marginTop: 12 }}
              >
                You have unsaved Top Pick changes.
              </div>
            )}

            {topPickSaveState === "saved" && (
              <div
                className="nf-admin-save-status saved"
                role="status"
                style={{ marginTop: 12 }}
              >
                Top Picks were saved successfully.
              </div>
            )}

            {topPickSaveState === "error" && (
              <div
                className="nf-admin-spun-blocked-help"
                role="alert"
                style={{ marginTop: 12 }}
              >
                The Top Picks could not be saved. Review the error
                above and try again.
              </div>
            )}
          </>
        )}

        {adminTab === "subscriptions" && (
          <>
            <div className="eyebrow" style={{ marginBottom: 8 }}>Honey Club · {activeSubCount} active</div>
            <AdminHoneyClubBillingCalendar subscriptions={subs} zones={cat?.zones || []} plans={cat?.plans || []} />

            <div
              className="card"
              style={{
                padding: 14,
                marginBottom: 12,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ fontWeight: 900, fontSize: 14 }}>
                  Fulfillment & Billing
                </div>
                <div style={{ marginTop: 3, fontSize: 12, color: c.brown, lineHeight: 1.45 }}>
                  Manage Home Delivery, Market Pickup, delivery details, and market-paid boxes.
                </div>
              </div>
              <a
                className="btn solid"
                href="/admin/honey-club"
                style={{ padding: "10px 13px", fontSize: 12.5, textDecoration: "none" }}
              >
                Open Fulfillment Admin
              </a>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
              <button className={`btn ${subView === "active" ? "on" : ""}`} style={{ padding: 10, fontSize: 13 }}
                onClick={() => setSubView("active")}>Active · {activeSubs.length}</button>
              <button className={`btn ${subView === "archived" ? "on" : ""}`} style={{ padding: 10, fontSize: 13 }}
                onClick={() => setSubView("archived")}>Archived · {archivedSubs.length}</button>
            </div>

            {shownSubs.length === 0 ? (
              <div className="card" style={{ padding: 18, textAlign: "center", color: c.tan, fontSize: 14 }}>
                {subView === "archived" ? "No archived subscriptions." : "No active subscriptions."}
              </div>
            ) : (
              <div style={{ marginBottom: 32 }}>
                {shownSubs.map((s) => {
                  const p = cat.plans.find((p) => p.id === s.plan_id);
                  const cx = s.status === "cancelled";
                  const pending = s.status === "pending";
                  const late = s.status === "past_due";
                  const skipScheduled = !!s.paused_until && s.paused_until >= api.today();
                  const canDelete = !s.square_subscription_id && (pending || cx);

                  const deliveryZip = String(s.delivery_zip || "")
                    .replace(/\D/g, "")
                    .slice(0, 5);

                  const deliveryZone = subscriptionDeliveryZone(s);

                  const deliveryDate = String(
                    s.next_delivery_date || ""
                  );

                  const deliveryActive =
                    s.method === "delivery" &&
                    s.status === "active";

                  const deliveryWaiting =
                    s.method === "delivery" &&
                    s.status === "pending";

                  const firstDeliveryReady =
                    deliveryActive &&
                    !deliveryDate &&
                    !s.last_delivered_at;

                  const deliverySkipped =
                    deliveryActive &&
                    skipScheduled &&
                    !firstDeliveryReady;

                  const deliveryReady =
                    deliveryActive &&
                    (
                      firstDeliveryReady ||
                      (
                        !deliverySkipped &&
                        Boolean(deliveryDate) &&
                        deliveryDate <= api.today()
                      )
                    );

                  const deliveryOverdue =
                    Boolean(deliveryDate) &&
                    deliveryReady &&
                    deliveryDate < api.today();

                  const cancellationRequest = openRequests.find(
                    (request) =>
                      request.request_kind ===
                        "continue_with_cancellation" &&
                      request.account_kind === "subscription" &&
                      String(
                        request.order_or_subscription_no || ""
                      )
                        .replace(/^#/, "")
                        .trim() === String(s.sub_no)
                  );

                  return (
                    <div key={s.id} className="card" style={{ padding: 13, marginBottom: 8, opacity: cx ? .62 : 1,
                      borderColor: cancellationRequest ? c.red : cx ? "#E2D6C4" : late ? c.red : pending ? c.orange : skipScheduled ? c.tan : c.sky }}>
                      <div style={{ display: "flex", alignItems: "baseline", gap: 9 }}>
                        <span className="num" style={{ fontSize: 22, color: c.darkBrown }}>#{s.sub_no}</span>
                        <span style={{ fontWeight: 600, fontSize: 14.5, flex: 1, minWidth: 0 }}>{s.customers?.name}</span>
                        <span className="num" style={{ fontSize: 19, color: c.brown }}>{p ? money(p.price) : "—"}</span>
                      </div>

                      {cancellationRequest && (
                        <div
                          style={{
                            marginTop: 8,
                            padding: "8px 10px",
                            border: `2px solid ${c.red}`,
                            borderRadius: 10,
                            background: "#FFF1F1",
                            color: c.red,
                            fontSize: 11.5,
                            fontWeight: 900,
                            letterSpacing: ".04em",
                          }}
                        >
                          CANCELLATION REQUESTED
                          {cancellationRequest.status ===
                            "in_progress"
                            ? " · IN PROGRESS"
                            : ""}
                        </div>
                      )}

                      <div style={{ fontSize: 12.5, color: c.brown, marginTop: 4 }}>
                        {p?.name || s.plan_id} · {s.cadence === "2mo" ? "Every 2 months" : "Monthly"} · {s.method}
                        {s.boxes_sent > 0 &&
                          ` · ${s.boxes_sent} ${
                            s.boxes_sent === 1
                              ? "box"
                              : "boxes"
                          } sent`}
                      </div>
                      <div style={{ fontSize: 12.5, color: c.tan }}>{s.customers?.phone} · {s.customers?.email}</div>

                      {s.method === "delivery" && (
                        <div
                          style={{
                            marginTop: 10,
                            padding: "12px 13px",
                            border: "1px solid #A8D3EA",
                            borderRadius: 11,
                            background: "#F2FAFE",
                            color: "#173C52",
                          }}
                        >
                          <div
                            style={{
                              color: "#147FBE",
                              fontSize: 12,
                              fontWeight: 900,
                              letterSpacing: ".07em",
                              textTransform: "uppercase",
                            }}
                          >
                            Delivery Schedule
                          </div>

                          {deliveryZone ? (
                            <>
                              <div
                                style={{
                                  marginTop: 5,
                                  fontSize: 16,
                                  fontWeight: 900,
                                  lineHeight: 1.35,
                                  color: c.darkBrown,
                                }}
                              >
                                {deliveryZone.day_label || "Delivery days"}
                                {" · "}
                                {deliveryZone.window_label || "Delivery window"}
                              </div>

                              <div
                                style={{
                                  marginTop: 4,
                                  fontSize: 13.5,
                                  lineHeight: 1.45,
                                  color: c.brown,
                                }}
                              >
                                {deliveryZip ? `ZIP ${deliveryZip} · ` : ""}
                                {deliveryZone.name}
                              </div>

                              {deliveryZone.cutoff_label && (
                                <div
                                  style={{
                                    marginTop: 3,
                                    fontSize: 13.5,
                                    fontWeight: 700,
                                    lineHeight: 1.45,
                                    color: "#315E78",
                                  }}
                                >
                                  {deliveryZone.cutoff_label}
                                </div>
                              )}
                            </>
                          ) : (
                            <div
                              style={{
                                marginTop: 5,
                                fontSize: 14,
                                fontWeight: 750,
                                lineHeight: 1.45,
                                color: c.red,
                              }}
                            >
                              {deliveryZip
                                ? `No delivery schedule is configured for ZIP ${deliveryZip}.`
                                : "Delivery ZIP is not available for this membership."}
                            </div>
                          )}
                        </div>
                      )}

                      {s.method === "delivery" && deliveryZone && !cx && (
                        <div
                          style={{
                            marginTop: 10,
                            padding: "12px 14px",
                            border: deliveryOverdue
                              ? `2px solid ${c.red}`
                              : deliveryReady
                                ? `2px solid ${c.gold}`
                                : deliveryWaiting
                                  ? "1px solid #E5BE58"
                                  : "1px solid #B9D9E9",
                            borderRadius: 12,
                            background: deliveryOverdue
                              ? "#FFF4F4"
                              : deliveryReady
                                ? "#FFFBED"
                                : deliveryWaiting
                                  ? "#FFFBEE"
                                  : "#F5FBFE",
                          }}
                        >
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "minmax(0,1fr) auto",
                              gap: 12,
                              alignItems: "center",
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  color: deliveryWaiting
                                    ? "#A36D00"
                                    : "#147FBE",
                                  fontSize: 12,
                                  fontWeight: 900,
                                  letterSpacing: ".08em",
                                  textTransform: "uppercase",
                                }}
                              >
                                Delivery Tracking
                              </div>

                              {deliveryWaiting ? (
                                <>
                                  <div
                                    style={{
                                      marginTop: 3,
                                      color: c.darkBrown,
                                      fontSize: 16,
                                      fontWeight: 900,
                                      lineHeight: 1.35,
                                    }}
                                  >
                                    Waiting for membership activation
                                  </div>

                                  <div
                                    style={{
                                      marginTop: 3,
                                      color: c.brown,
                                      fontSize: 14,
                                      lineHeight: 1.45,
                                    }}
                                  >
                                    A delivery date will populate automatically
                                    after Square confirms the membership.
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div
                                    style={{
                                      marginTop: 3,
                                      color: c.darkBrown,
                                      fontSize: 16,
                                      fontWeight: 900,
                                      lineHeight: 1.35,
                                    }}
                                  >
                                    {firstDeliveryReady
                                      ? "Current box ready for delivery"
                                      : `${
                                          deliverySkipped
                                            ? "Next planned delivery: "
                                            : "Next delivery: "
                                        }${
                                          deliveryDate
                                            ? fmt(parseDay(deliveryDate))
                                            : "Schedule unavailable"
                                        }`}
                                  </div>

                                  <div
                                    style={{
                                      marginTop: 3,
                                      color: c.brown,
                                      fontSize: 14,
                                      lineHeight: 1.45,
                                    }}
                                  >
                                    {deliveryZone.day_label}

                                    {deliveryZone.window_label
                                      ? ` · ${deliveryZone.window_label}`
                                      : ""}
                                  </div>
                                </>
                              )}
                            </div>

                            <span
                              style={{
                                padding: "6px 9px",
                                borderRadius: 999,
                                background: deliveryOverdue
                                  ? c.red
                                  : deliveryReady
                                    ? c.gold
                                    : deliveryWaiting
                                      ? "#FFF0B8"
                                      : deliverySkipped
                                        ? "#E9E0F5"
                                        : "#DCEFF8",
                                color: deliveryOverdue
                                  ? "#FFF"
                                  : c.darkBrown,
                                fontSize: 11.5,
                                fontWeight: 900,
                                letterSpacing: ".04em",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {deliveryOverdue
                                ? "OVERDUE"
                                : deliveryReady
                                  ? "READY TO DELIVER"
                                  : deliveryWaiting
                                    ? "WAITING FOR ACTIVATION"
                                    : deliverySkipped
                                      ? "SKIPPED"
                                      : "UPCOMING"}
                            </span>
                          </div>

                          {deliveryActive &&
                            !deliveryWaiting &&
                            s.last_delivered_at && (
                              <div
                                style={{
                                  marginTop: 8,
                                  paddingTop: 8,
                                  borderTop: "1px solid #D6E8F0",
                                  color: c.brown,
                                  fontSize: 13.5,
                                  lineHeight: 1.45,
                                }}
                              >
                                Last delivered:{" "}
                                <strong>
                                  {new Date(
                                    s.last_delivered_at
                                  ).toLocaleString(undefined, {
                                    month: "short",
                                    day: "numeric",
                                    year: "numeric",
                                  })}
                                </strong>
                              </div>
                            )}

                          {deliverySkipped && deliveryDate && (
                            <div
                              style={{
                                marginTop: 8,
                                paddingTop: 8,
                                borderTop: "1px solid #D6E8F0",
                                color: c.brown,
                                fontSize: 13.5,
                                lineHeight: 1.45,
                              }}
                            >
                              The skipped box has already been removed
                              from the delivery schedule. The date above
                              is the next box to deliver.
                            </div>
                          )}

                          {deliveryActive &&
                            !deliverySkipped &&
                            (deliveryDate || firstDeliveryReady) && (
                              <button
                                type="button"
                                className={
                                  deliveryReady
                                    ? "btn solid"
                                    : "btn ghost"
                                }
                                disabled={
                                  !deliveryReady ||
                                  pending ||
                                  late ||
                                  cx
                                }
                                style={{
                                  width: "100%",
                                  minHeight: 42,
                                  marginTop: 10,
                                  padding: "8px 13px",
                                  fontSize: 15,
                                  fontWeight: 900,
                                }}
                                onClick={async () => {
                                  if (
                                    !confirm(
                                      `Mark Honey Club #${s.sub_no} as delivered?`
                                    )
                                  ) {
                                    return;
                                  }

                                  try {
                                    await api.markSubscriptionDelivered(
                                      s.id
                                    );

                                    await pull();
                                    setErr(null);
                                  } catch (error) {
                                    setErr(
                                      error.message ||
                                        "The delivery could not be recorded."
                                    );
                                  }
                                }}
                              >
                                {deliveryReady
                                  ? "Mark Delivered"
                                  : `Available ${fmt(
                                      parseDay(deliveryDate)
                                    )}`}
                              </button>
                            )}
                        </div>
                      )}

                      {(s.flavor_mode || s.flavor_preferences?.length || s.flavor_requests) && (
                        <div className="nf-admin-flavor-preferences">
                          <strong>{s.flavor_mode === "request" ? "Flavor requests" : "Surprise preference"}</strong>
                          {s.flavor_preferences?.length > 0 && (
                            <span>{s.flavor_preferences.join(" · ")}</span>
                          )}
                          {s.flavor_requests && <em>{s.flavor_requests}</em>}
                        </div>
                      )}
                      {pending && (
                        <div
                          style={{
                            marginTop: 9,
                            padding: "11px 12px",
                            border: "1px solid #E2B62F",
                            borderRadius: 10,
                            background: "#FFF9DE",
                          }}
                        >
                          <div
                            style={{
                              color: "#8A5900",
                              fontSize: 13,
                              fontWeight: 900,
                              lineHeight: 1.4,
                            }}
                          >
                            {s.square_subscription_id
                              ? "SQUARE MEMBERSHIP FOUND — waiting for Square activation."
                              : "SQUARE PAYMENT STATUS NOT YET SYNCED"}
                          </div>

                          <div
                            style={{
                              marginTop: 4,
                              color: c.brown,
                              fontSize: 13.5,
                              lineHeight: 1.5,
                            }}
                          >
                            {s.square_subscription_id
                              ? "The Square subscription exists, but it is not active yet. Do not prepare the box until activation is confirmed."
                              : "If this customer already completed Square checkout, check Square now to repair a missed confirmation."}
                          </div>

                          <button
                            type="button"
                            className="btn"
                            style={{
                              width: "100%",
                              marginTop: 9,
                              padding: "9px 12px",
                              fontSize: 13.5,
                              fontWeight: 850,
                              borderColor: "#D8A800",
                            }}
                            onClick={async () => {
                              try {
                                const result =
                                  await api.syncSubscriptionSquare(
                                    s.id
                                  );

                                if (!result.synced) {
                                  setErr(
                                    result.message ||
                                      "Square has not confirmed this membership yet."
                                  );
                                  return;
                                }

                                await pull();
                                setErr(null);

                                alert(
                                  result.message ||
                                    "Square status synchronized."
                                );
                              } catch (error) {
                                setErr(
                                  error.message ||
                                    "Square status could not be checked."
                                );
                              }
                            }}
                          >
                            Check Square Status
                          </button>
                        </div>
                      )}
                      {skipScheduled && <div style={{ fontSize: 11.5, color: c.brown, fontWeight: 700, marginTop: 6 }}>
                        NEXT BOX SKIPPED — resumes after {s.paused_until}.
                      </div>}

                      {subView === "active" ? (
                        <div style={{ marginTop: 10 }}>
                          {!cx && (
                            <div style={{ display: "flex", gap: 6 }}>
                              <button className={`btn ${skipScheduled ? "on" : ""}`} style={{ flex: 1, padding: 8, fontSize: 12.5 }}
                                disabled={pending || late || skipScheduled}
                                onClick={() => confirm(`Skip the next box for #${s.sub_no}?`) &&
                                  guard(() => api.subAction(s.id, "skip"))}>
                                {skipScheduled ? "Next box skipped ✓" : "Skip next box"}
                              </button>
                              <button className="btn danger" style={{ padding: "8px 12px", fontSize: 12.5 }}
                                onClick={() => confirm(`Cancel #${s.sub_no}?`) &&
                                  guard(() => api.subAction(s.id, "cancel"))}>
                                  {cancellationRequest
                                    ? "Complete cancellation"
                                    : "Cancel"}
                                </button>
                            </div>
                          )}
                          <button className="btn ghost" style={{ width: "100%", padding: "9px 12px", marginTop: 7, fontSize: 12.5 }}
                            onClick={() => confirm(`Archive subscription #${s.sub_no}?`) &&
                              guard(() => api.archiveSubscription(s.id))}>
                            Archive subscription
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: "grid", gridTemplateColumns: canDelete ? "1fr 1fr" : "1fr", gap: 7, marginTop: 10 }}>
                          <button className="btn" style={{ padding: "9px 12px", fontSize: 12.5 }}
                            onClick={() => guard(() => api.restoreSubscription(s.id))}>Restore</button>
                          {canDelete && (
                            <button className="btn danger" style={{ padding: "9px 12px", fontSize: 12.5 }}
                              onClick={() => confirm(`Permanently delete subscription #${s.sub_no}?`) &&
                                guard(() => api.deleteArchivedSubscription(s.id))}>
                              Delete permanently
                            </button>
                          )}
                          {!canDelete && <div style={{ fontSize: 11.5, color: c.brown, textAlign: "center" }}>
                            Square-connected or active subscriptions remain archived for safety.
                          </div>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {adminTab === "markets" && (
          <>
            <div className="eyebrow" style={{ marginBottom: 6 }}>Market venues</div>
            <p style={{ fontSize: 13, color: c.brown, margin: "0 0 10px", lineHeight: 1.55 }}>
              Save each venue once as a template. Every scheduled date keeps its own hours and location, so future weeks can be changed without rewriting earlier listings.
            </p>
            {cat.venues.map((v) => (
              <div key={v.id} className="card" style={{ padding: 11, marginBottom: 7, display: "grid", gap: 6 }}>
                <div style={{ display: "flex", gap: 6 }}>
                  <input defaultValue={v.name} placeholder="Market name"
                    onBlur={(e) => e.target.value !== v.name && guard(() => api.updateVenue(v.id, { name: e.target.value }))} />
                  <button className="btn" aria-label="Delete venue" style={{ width: 42, flexShrink: 0, color: c.red }}
                    onClick={() => confirm(`Delete ${v.name} and its dates?`) && guard(() => api.deleteVenue(v.id))}>×</button>
                </div>
                <input defaultValue={v.where_at} placeholder="Where — park, street, booth #"
                  onBlur={(e) => e.target.value !== v.where_at && guard(() => api.updateVenue(v.id, { where_at: e.target.value }))} />
                <input defaultValue={v.hours} placeholder="9 AM – 1 PM"
                  onBlur={(e) => e.target.value !== v.hours && guard(() => api.updateVenue(v.id, { hours: e.target.value }))} />
              </div>
            ))}
            <button className="btn" style={{ width: "100%", padding: 12, marginBottom: 26 }}
              onClick={() => guard(() => api.addVenue({ name: "New market", where_at: "", hours: "" }))}>
              + Save a new venue
            </button>

            <div className="eyebrow" style={{ marginBottom: 6 }}>Market dates</div>
            {dates.map((m) => {
              const past = m.day < today;
              const removed = m.active === false;
              const savedWhere = m.where_at ?? m.venues?.where_at ?? "";
              const savedHours = m.hours ?? m.venues?.hours ?? "";
              return (
                <div key={m.id} className="card" style={{
                  padding: 12,
                  marginBottom: 7,
                  display: "grid",
                  gap: 8,
                  opacity: past || removed ? .58 : 1,
                  borderColor: removed ? "#D8CCBA" : c.amber,
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span className="num" style={{ fontSize: 19, color: c.darkBrown, whiteSpace: "nowrap" }}>
                      {fmt(parseDay(m.day))}
                    </span>
                    <span style={{ flex: 1, fontSize: 13.5, minWidth: 0 }}>{m.venues?.name}</span>
                    {past && <span style={{ fontSize: 10.5, color: c.tan, fontWeight: 700 }}>PAST</span>}
                    {removed && <span style={{ fontSize: 10.5, color: c.red, fontWeight: 800 }}>REMOVED</span>}
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
                    <input
                      defaultValue={savedWhere}
                      placeholder="Location for this date"
                      onBlur={(event) => {
                        if (event.target.value !== savedWhere) {
                          guard(() => api.updateMarketDate(m.id, {
                            where_at: event.target.value || null,
                          }));
                        }
                      }}
                    />
                    <input
                      defaultValue={savedHours}
                      placeholder="Hours for this date"
                      onBlur={(event) => {
                        if (event.target.value !== savedHours) {
                          guard(() => api.updateMarketDate(m.id, {
                            hours: event.target.value || null,
                          }));
                        }
                      }}
                    />
                  </div>

                  <button
                    className={removed ? "btn" : "btn ghost"}
                    style={{ width: "100%", padding: 8, fontSize: 12, color: removed ? c.darkBrown : c.red }}
                    onClick={() => guard(() => removed
                      ? api.restoreMarketDate(m.id)
                      : api.removeMarketDate(m.id))}
                  >
                    {removed ? "Restore to schedule" : "Remove from public schedule"}
                  </button>
                </div>
              );
            })}
            <div className="card" style={{ padding: 12, marginTop: 8, marginBottom: 26 }}>
              <div className="eyebrow" style={{ marginBottom: 8 }}>Schedule another market date</div>
              <p style={{ fontSize: 12.5, color: c.brown, margin: "0 0 8px", lineHeight: 1.5 }}>
                Choose any future date, then select the venue. This creates a new occurrence and does not change dates already scheduled.
              </p>
              <input type="date" min={today} value={newDay} onChange={(e) => setNewDay(e.target.value)} />
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                {cat.venues.map((v) => (
                  <button key={v.id} className="btn" disabled={!newDay} style={{ padding: "8px 12px", fontSize: 12.5 }}
                    onClick={() => guard(async () => { await api.addMarketDate(v.id, newDay); setNewDay(""); })}>
                    + {v.name}
                  </button>
                ))}
              </div>
              {!newDay && <div style={{ fontSize: 12, color: c.tan, marginTop: 7 }}>Pick a date, then tap a venue.</div>}
            </div>

            <div className="eyebrow" style={{ marginBottom: 6 }}>Blocked delivery days</div>
            {cat.blockedDates.slice().sort().map((d) => (
              <div key={d} className="card" style={{ padding: "9px 12px", marginBottom: 6, display: "flex", alignItems: "center", gap: 10 }}>
                <span className="num" style={{ fontSize: 19, color: c.red }}>{fmt(parseDay(d))}</span>
                <span style={{ flex: 1 }} />
                <button className="btn ghost" aria-label="Unblock" style={{ width: 26, color: c.tan }}
                  onClick={() => guard(() => api.unblockDay(d))}>×</button>
              </div>
            ))}
            <div style={{ display: "flex", gap: 7, marginBottom: 30 }}>
              <input type="date" min={today} value={blockDay} onChange={(e) => setBlockDay(e.target.value)} />
              <button className="btn" disabled={!blockDay} style={{ padding: "0 18px", flexShrink: 0 }}
                onClick={() => guard(async () => { await api.blockDay(blockDay); setBlockDay(""); })}>Block</button>
            </div>
          </>
        )}

        {adminTab === "partnerCommerce" && (
          <AdminPartnerCommerce />
        )}

        {adminTab === "partnerEvents" && (
          <AdminPartnerEvents />
        )}

        {adminTab === "partnerResources" && (
          <AdminPartnerResources />
        )}

        {adminTab === "retail" && (
          <>
            <div className="eyebrow" style={{ marginBottom: 6 }}>Retail locations</div>
            <p style={{ fontSize: 13, color: c.brown, margin: "0 0 12px", lineHeight: 1.55 }}>
              Active stores appear in customer ZIP searches. Search ZIPs can include nearby areas a store serves.
            </p>

            {retailLocations.map((location) => (
              <div key={location.id} className="card"
                style={{
                  padding: 12,
                  marginBottom: 9,
                  opacity: location.active ? 1 : .62,
                  borderColor: location.active ? c.amber : "#D8CCBA"
                }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                  <div style={{ flex: 1, fontWeight: 700, color: c.darkBrown }}>
                    {location.name || "New retailer"}
                  </div>
                  <button className={`btn ${location.active ? "on" : ""}`}
                    style={{ padding: "7px 10px", fontSize: 11 }}
                    onClick={() => guard(() =>
                      api.updateRetailLocation(location.id, { active: !location.active })
                    )}>
                    {location.active ? "Active ✓" : "Hidden"}
                  </button>
                </div>

                <div style={{ display: "grid", gap: 7 }}>
                  <input defaultValue={location.name || ""} placeholder="Business name"
                    onBlur={(e) => e.target.value !== (location.name || "") &&
                      guard(() => api.updateRetailLocation(location.id, { name: e.target.value }))} />

                  <input defaultValue={location.address_line_1 || ""} placeholder="Street address"
                    onBlur={(e) => e.target.value !== (location.address_line_1 || "") &&
                      guard(() => api.updateRetailLocation(location.id, { address_line_1: e.target.value }))} />

                  <input defaultValue={location.address_line_2 || ""} placeholder="Suite, booth, or building (optional)"
                    onBlur={(e) => e.target.value !== (location.address_line_2 || "") &&
                      guard(() => api.updateRetailLocation(location.id, { address_line_2: e.target.value || null }))} />

                  <div style={{ display: "grid", gridTemplateColumns: "1.4fr .65fr .8fr", gap: 7 }}>
                    <input defaultValue={location.city || ""} placeholder="City"
                      onBlur={(e) => e.target.value !== (location.city || "") &&
                        guard(() => api.updateRetailLocation(location.id, { city: e.target.value }))} />
                    <input defaultValue={location.state || "MI"} maxLength={2} placeholder="MI"
                      onBlur={(e) => guard(() =>
                        api.updateRetailLocation(location.id, { state: e.target.value.toUpperCase() || "MI" })
                      )} />
                    <input defaultValue={location.zip || ""} maxLength={5} inputMode="numeric" placeholder="ZIP"
                      onBlur={(e) => e.target.value !== (location.zip || "") &&
                        guard(() => api.updateRetailLocation(location.id, { zip: e.target.value.replace(/\D/g, "") }))} />
                  </div>

                  <input
                    defaultValue={(location.search_zips || []).join(", ")}
                    placeholder="Nearby search ZIPs — comma separated"
                    onBlur={(e) => {
                      const search_zips = e.target.value
                        .split(",")
                        .map((z) => z.trim().replace(/\D/g, ""))
                        .filter((z) => z.length === 5);

                      guard(() => api.updateRetailLocation(location.id, { search_zips }));
                    }}
                  />

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
                    <input defaultValue={location.phone || ""} placeholder="Phone"
                      onBlur={(e) => e.target.value !== (location.phone || "") &&
                        guard(() => api.updateRetailLocation(location.id, { phone: e.target.value || null }))} />
                    <input defaultValue={location.email || ""} placeholder="Email"
                      onBlur={(e) => e.target.value !== (location.email || "") &&
                        guard(() => api.updateRetailLocation(location.id, { email: e.target.value || null }))} />
                  </div>

                  <input defaultValue={location.website || ""} placeholder="Website"
                    onBlur={(e) => e.target.value !== (location.website || "") &&
                      guard(() => api.updateRetailLocation(location.id, { website: e.target.value || null }))} />

                  <textarea defaultValue={location.notes || ""} rows={2}
                    placeholder="Customer-facing note (optional)"
                    onBlur={(e) => e.target.value !== (location.notes || "") &&
                      guard(() => api.updateRetailLocation(location.id, { notes: e.target.value || null }))} />
                </div>

                <button className="btn danger"
                  style={{ width: "100%", padding: 9, marginTop: 9, fontSize: 12 }}
                  onClick={() =>
                    confirm(`Permanently delete ${location.name || "this retailer"}?`) &&
                    guard(() => api.deleteRetailLocation(location.id))
                  }>
                  Delete retailer
                </button>
              </div>
            ))}

            <button className="btn solid"
              style={{ width: "100%", padding: 12, marginTop: 5, marginBottom: 40 }}
              onClick={() => guard(() => api.addRetailLocation({
                name: "New retailer",
                address_line_1: "",
                city: "",
                state: "MI",
                zip: "",
                search_zips: [],
                active: false,
                sort: retailLocations.length,
              }))}>
              + Add retailer
            </button>
          </>
        )}

        {adminTab === "requests" && (
          <>
            <div className="eyebrow" style={{ marginBottom: 7 }}>
              Customer requests · {newRequestCount} new
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
              <button className={`btn ${requestView === "open" ? "on" : ""}`}
                style={{ padding: 10, fontSize: 13 }}
                onClick={() => setRequestView("open")}>
                Open · {openRequests.length}
              </button>
              <button className={`btn ${requestView === "resolved" ? "on" : ""}`}
                style={{ padding: 10, fontSize: 13 }}
                onClick={() => setRequestView("resolved")}>
                Resolved · {resolvedRequests.length}
              </button>
            </div>

            {shownRequests.length === 0 && (
              <div className="card"
                style={{ padding: 22, textAlign: "center", color: c.tan, fontSize: 14, marginBottom: 35 }}>
                {requestView === "resolved"
                  ? "No resolved customer requests."
                  : "No open customer requests."}
              </div>
            )}

            {shownRequests.map((request) => {
              const kindLabels = {
                skip_next_box: "Skip my next box",
                continue_with_cancellation: "Continue with cancellation",
                special_request: "Special request",
                other: "Other",
              };

              const statusLabels = {
                new: "New",
                in_progress: "In Progress",
                resolved: "Resolved",
              };

              return (
                <div key={request.id} className="card"
                  style={{
                    padding: 14,
                    marginBottom: 9,
                    borderColor:
                      request.status === "new"
                        ? c.amber
                        : request.status === "in_progress"
                          ? c.sky
                          : "#8FA97B",
                  }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="display" style={{ fontSize: 24, color: c.darkBrown }}>
                        {kindLabels[request.request_kind] || request.request_kind}
                      </div>
                      <div style={{ fontSize: 12, color: c.tan, marginTop: 3 }}>
                        {new Date(request.created_at).toLocaleString()}
                      </div>
                    </div>
                    <span className="tag"
                      style={{
                        background:
                          request.status === "new"
                            ? c.orange
                            : request.status === "in_progress"
                              ? c.sky
                              : "#6E8C58",
                      }}>
                      {statusLabels[request.status] || request.status}
                    </span>
                  </div>

                  <div style={{ fontSize: 13.5, lineHeight: 1.6, marginTop: 10 }}>
                    <div><strong>{request.name}</strong></div>
                    <div>{request.email}</div>
                    {request.phone && <div>{request.phone}</div>}
                    <div style={{ marginTop: 6, color: c.brown }}>
                      {request.account_kind === "subscription"
                        ? "Honey Club"
                        : request.account_kind === "order"
                          ? "Order"
                          : "General"}
                      {request.order_or_subscription_no
                        ? ` · #${request.order_or_subscription_no.replace(/^#/, "")}`
                        : ""}
                    </div>
                  </div>

                  {request.details && (
                    <div style={{
                      marginTop: 10,
                      padding: 11,
                      borderRadius: 10,
                      background: "#FBF7F1",
                      fontSize: 13.5,
                      lineHeight: 1.6,
                      minWidth: 0,
                      maxWidth: "100%",
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                      wordBreak: "break-word",
                    }}>
                      {request.details}
                    </div>
                  )}

                  <div className="eyebrow" style={{ marginTop: 12, marginBottom: 7 }}>
                    Status
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 7 }}>
                    {[
                      ["new", "New"],
                      ["in_progress", "In Progress"],
                      ["resolved", "Resolved"],
                    ].map(([status, label]) => (
                      <button key={status}
                        className={`btn ${request.status === status ? "on" : ""}`}
                        style={{ padding: "9px 5px", fontSize: 11 }}
                        onClick={() => guard(() =>
                          api.updateCustomerRequest(request.id, { status })
                        )}>
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="eyebrow" style={{ marginTop: 12, marginBottom: 7 }}>
                    Admin notes
                  </div>
                  <textarea
                    defaultValue={request.admin_notes || ""}
                    rows={3}
                    placeholder="Private notes, follow-up details, or what was completed"
                    onBlur={(e) => {
                      if (e.target.value !== (request.admin_notes || "")) {
                        guard(() => api.updateCustomerRequest(request.id, {
                          admin_notes: e.target.value || null,
                        }));
                      }
                    }}
                  />

                  {request.status === "resolved" && (
                    <button className="btn danger"
                      style={{ width: "100%", padding: 9, marginTop: 9, fontSize: 12 }}
                      onClick={() =>
                        confirm("Permanently delete this resolved request?") &&
                        guard(() => api.deleteCustomerRequest(request.id))
                      }>
                      Delete resolved request
                    </button>
                  )}
                </div>
              );
            })}

            <div style={{ height: 30 }} />
          </>
        )}

        {adminTab === "inventory" && (
          <>
            <div className="eyebrow" style={{ marginBottom: 6 }}>Flavors &amp; inventory</div>
            <p style={{ fontSize: 13, color: c.brown, margin: "0 0 10px", lineHeight: 1.55 }}>
              Open a flavor to set the exact jars on hand for every size and texture. Saving zero marks it out of stock.
            </p>
            <section className="nf-admin-spun-card">
              <div>
                <div className="eyebrow">Seasonal texture availability</div>
                <h3>Spun Honey Storefront Control</h3>
                <p>
                  Turn Spun off during hot weather or whenever it cannot be offered safely. Customers will see your
                  custom message and the Spun option will appear unavailable.
                </p>
              </div>

              <label className="nf-admin-spun-toggle">
                <input
                  type="checkbox"
                  checked={spunEnabledDraft}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setSpunEnabledDraft(enabled);
                    setSpunSaveState("unsaved");

                    if (enabled) {
                      setSpunBlockedHelp("");
                    }
                  }}
                />
                <span>{spunEnabledDraft ? "Spun is available" : "Spun is unavailable"}</span>
              </label>

              <textarea
                rows={3}
                value={spunMessageDraft}
                onChange={(event) => {
                  setSpunMessageDraft(event.target.value);
                  setSpunSaveState("unsaved");
                }}
                placeholder="Explain why Spun is temporarily unavailable."
              />

              <button
                type="button"
                className="btn solid nf-admin-spun-save"
                disabled={spunSaveState === "saving"}
                onClick={saveSpunAvailability}
              >
                {spunSaveState === "saving"
                  ? "Saving..."
                  : spunSaveState === "saved"
                    ? "Saved ✓"
                    : "Save Spun availability"}
              </button>

              {spunSaveState === "unsaved" && (
                <div className="nf-admin-save-status unsaved" role="status">
                  You have an unsaved Spun availability change.
                </div>
              )}

              {spunSaveState === "saved" && (
                <div className="nf-admin-save-status saved" role="status">
                  Spun storefront availability was updated successfully.
                </div>
              )}

              {spunBlockedHelp && (
                <div className="nf-admin-spun-blocked-help" role="status">
                  {spunBlockedHelp}
                </div>
              )}
            </section>

            {sortedFlavors.map((f, index) => {
              const open = openFlavor === f.id;
              const out = cat.sizes
                .filter((s) => !BULK_SIZE_IDS.has(s.id) || isAllowedBulkFlavor(s.id, f.name))
                .flatMap((s) =>
                  TYPES.filter((t) => !BULK_SIZE_IDS.has(s.id) || t.id === "regular")
                    .map((t) => !api.inStock(f, s.id, t.id))
                )
                .filter(Boolean).length;

              const categoryId = flavorCategoryFor(f.id);
              const previousCategoryId =
                index > 0
                  ? flavorCategoryFor(sortedFlavors[index - 1].id)
                  : null;

              const categoryLabel =
                flavorCategoryOptions.find(
                  (category) => category.id === categoryId
                )?.label || "Other";

              return (
                <Fragment key={f.id}>
                  {categoryId !== previousCategoryId && (
                    <div className="nf-admin-flavor-category-heading">
                      <div>{categoryLabel}</div>
                      <span>
                        {
                          sortedFlavors.filter(
                            (flavor) =>
                              flavorCategoryFor(flavor.id) === categoryId
                          ).length
                        }{" "}
                        flavors
                      </span>
                    </div>
                  )}

                  <div className={`card nf-admin-flavor-card ${f.active === false ? "hidden" : ""}`}
                    style={{ marginBottom: 6,
                      borderColor: cat.bestSeller === f.name ? c.orange : "#E2D6C4" }}>
                  <div style={{ padding: "8px 10px", display: "flex", alignItems: "center", gap: 8 }}>
                    <button aria-label="Best seller" style={{ background: "none", border: "none", cursor: "pointer",
                      fontSize: 17, width: 22, padding: 0, color: cat.bestSeller === f.name ? c.orange : "#DDD2C0" }}
                      onClick={() => guard(() => api.setBestSeller(cat.bestSeller === f.name ? "" : f.name))}>★</button>
                    <span style={{ width: 18, height: 18, borderRadius: "50%", background: f.hex,
                      flexShrink: 0, border: "1px solid #DDD2C0" }} />
                    <button onClick={() => setOpenFlavor(open ? null : f.id)}
                      style={{ flex: 1, minWidth: 0, background: "none", border: "none", cursor: "pointer",
                        textAlign: "left", padding: "6px 0", font: "inherit", fontSize: 14, fontWeight: 600 }}>
                      {f.name}

                      <span
                        className={`nf-admin-visibility-badge ${
                          f.active === false ? "hidden" : "visible"
                        }`}
                      >
                        {f.active === false
                          ? "Hidden from storefront"
                          : "Visible on storefront"}
                      </span>

                      {out > 0 && (
                        <span className="nf-admin-out-count">
                          {out} out
                        </span>
                      )}
                    </button>

                    <span style={{ color: c.tan, fontSize: 13 }}>
                      {open ? "▾" : "▸"}
                    </span>

                    <button
                      type="button"
                      className={`btn nf-admin-visibility-button ${
                        f.active === false ? "show" : "hide"
                      }`}
                      onClick={() => {
                        if (f.active === false) {
                          guard(() => api.restoreFlavor(f.id));
                          return;
                        }

                        if (
                          confirm(
                            `Hide ${f.name} from the storefront? It will remain available in Admin and can be shown again later.`
                          )
                        ) {
                          guard(() => api.deleteFlavor(f.id));
                        }
                      }}
                    >
                      {f.active === false
                        ? "Show on storefront"
                        : "Hide from storefront"}
                    </button>
                  </div>

                  {open && (
                    <div style={{ padding: "0 10px 12px" }}>
                      <div className="nf-admin-flavor-settings">
                        <label>
                          <span>Flavor category</span>
                          <select
                            value={flavorCategoryFor(f.id)}
                            onChange={(event) =>
                              guard(() =>
                                api.setFlavorCategory(
                                  f.id,
                                  event.target.value
                                )
                              )
                            }
                          >
                            {flavorCategoryOptions.map((category) => (
                              <option
                                key={category.id}
                                value={category.id}
                              >
                                {category.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <div className="nf-admin-flavor-status">
                          <span>Storefront status</span>
                          <strong>
                            {f.active === false
                              ? "Hidden"
                              : "Visible"}
                          </strong>
                        </div>
                      </div>

                      <div className="card" style={{ padding: 10, marginTop: 8, boxShadow: "none" }}>
                        <div className="eyebrow" style={{ marginBottom: 8 }}>Storefront lid image</div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          {flavorImage(f) ? (
                            <img className="nf-admin-flavor-image" src={flavorImage(f)} alt={`${f.name} lid`} />
                          ) : (
                            <div className="nf-admin-flavor-image" style={{
                              display: "grid",
                              placeItems: "center",
                              color: c.tan,
                              fontSize: 11,
                              textAlign: "center",
                              padding: 6,
                            }}>
                              No image
                            </div>
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              style={{ fontSize: 12, padding: 9 }}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                guard(() => api.uploadFlavorImage(f.id, file));
                                e.target.value = "";
                              }}
                            />
                            <div style={{ fontSize: 11, color: c.tan, marginTop: 5, lineHeight: 1.4 }}>
                              PNG, JPG, or WebP. A new upload replaces the storefront image for every size and texture.
                            </div>
                          </div>
                        </div>
                      </div>

                      {TYPES.map((t) => {
                        const spunLocked =
                          t.id === "spun" && !spunEnabledDraft;

                        return (
                        <div
                          key={t.id}
                          className={spunLocked ? "nf-admin-spun-locked-section" : ""}
                          style={{ marginTop: 10 }}
                        >
                          <div style={{ fontSize: 11.5, fontWeight: 700, color: c.brown, marginBottom: 6 }}>
                            {t.name.toUpperCase()}
                          </div>

                          {spunLocked && (
                            <div className="nf-admin-spun-lock-note">
                              Spun storefront availability is off. Turn it on above to make Spun inventory changes.
                            </div>
                          )}
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6 }}>
                            {cat.sizes.filter((s) => !BULK_SIZE_IDS.has(s.id) || (t.id === "regular" && isAllowedBulkFlavor(s.id, f.name))).map((s) => {
                              const on = spunLocked
                                ? false
                                : api.inStock(f, s.id, t.id);

                              const count = api.stockCount(
                                f,
                                s.id,
                                t.id
                              );
                              return (
                                <div key={s.id} className="card" style={{ padding: 8, boxShadow: "none",
                                  background: on ? "#FFFBF0" : "#FBF7F1",
                                  borderColor: on ? c.amber : "#D9CDBB" }}>
                                  <div style={{ fontSize: 11.5, fontWeight: 700, color: c.darkBrown, marginBottom: 5 }}>{s.label}</div>
                                  <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    defaultValue={count}
                                    placeholder="0"
                                    disabled={spunLocked}
                                    aria-label={`${f.name} ${s.label} ${t.name} quantity`}
                                    style={{
                                      padding: "8px 7px",
                                      fontSize: 14,
                                      textAlign: "center",
                                    }}
                                    onBlur={(event) => {
                                      if (spunLocked) return;

                                      guard(() =>
                                        api.setStockCount(
                                          f.id,
                                          s.id,
                                          t.id,
                                          event.target.value
                                        )
                                      );
                                    }}
                                  />

                                  <button
                                    className={`btn ${
                                      on ? "on" : ""
                                    } ${
                                      spunLocked
                                        ? "nf-admin-stock-locked"
                                        : ""
                                    }`}
                                    aria-disabled={spunLocked}
                                    style={{
                                      width: "100%",
                                      padding: "6px 3px",
                                      marginTop: 6,
                                      fontSize: 11,
                                    }}
                                    onClick={() => {
                                      if (spunLocked) {
                                        setSpunBlockedHelp(
                                          "Turn Spun Storefront Availability on to make changes."
                                        );
                                        return;
                                      }

                                      guard(() =>
                                        api.setStock(
                                          f.id,
                                          s.id,
                                          t.id,
                                          !on
                                        )
                                      );
                                    }}
                                  >
                                    {spunLocked
                                      ? "Unavailable"
                                      : on
                                        ? "Available ✓"
                                        : "Out ✕"}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                        );
                      })}
                      <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
                        <button className="btn" style={{ flex: 1, padding: 8, fontSize: 12 }}
                          onClick={() => guard(() => api.setFlavorStockAll(f.id, true))}>All available</button>
                        <button className="btn" style={{ flex: 1, padding: 8, fontSize: 12 }}
                          onClick={() => guard(() => api.setFlavorStockAll(f.id, false))}>All out</button>
                      </div>
                    </div>
                  )}
                  </div>
                </Fragment>
              );
            })}
            <button className="btn" style={{ width: "100%", padding: 12, marginTop: 6, marginBottom: 40 }}
              onClick={() => { const n = prompt("Flavor name?"); if (n) guard(() => api.addFlavor(n, "#F7C41C")); }}>
              + Add a flavor
            </button>
          </>
        )}
          </main>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   POLICY
   ============================================================ */
function About({ Header, onBack, onSearch, onContact }) {
  const sections = [
    ["difference-story", "Our Story"],
    ["difference-quality", "Quality"],
    ["difference-raw", "Raw & Unfiltered"],
    ["difference-ingredients", "Real Ingredients"],
    ["difference-small-batch", "Small Batch"],
    ["difference-michigan", "Made in Michigan"],
    ["difference-safety", "Food Safety"],
    ["difference-flavor", "Flavor"],
  ];

  const goToSection = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="nf nf-difference-page"><style>{CSS}</style>
      <Header eyebrow="The NectarFusions Difference" title="Nature’s Happiness | Honey Infused." right={
        <button className="btn ghost nf-back-to-shop" onClick={onBack}>Back to shop</button>
      } />

      <main className="nf-wrap nf-difference-main">
        <section
          className="nf-difference-intro"
          aria-labelledby="difference-intro-title"
        >
          <div className="nf-modern-kicker">
            What makes NectarFusions different
          </div>

          <h2 id="difference-intro-title">
            <span className="nf-difference-intro-line">
              Michigan honey,
            </span>
            <span className="nf-difference-intro-line nf-difference-intro-second-line">
              thoughtfully transformed
            </span>
          </h2>

          <p>
            NectarFusions is a Michigan-based specialty honey company specializing in raw, locally sourced Michigan honey and handcrafted honey infusions made with real fruits, herbs, and spices. Based in Coleman, Michigan, the company offers a growing collection of natural, fruit-infused, spicy, and specialty honeys for everyday use, gifting, retail, and wholesale distribution.
          </p>

        </section>

        <nav
          className="nf-difference-jump nf-difference-jump-sticky"
          aria-label="Explore the NectarFusions Difference"
        >
          <span>Explore</span>

          <div>
            {sections.map(([id, label]) => (
              <button
                type="button"
                key={id}
                onClick={() => goToSection(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </nav>

        <section
          id="difference-story"
          className="nf-difference-hero nf-difference-story nf-about-anchor"
        >
          <div className="nf-story-gallery nf-story-gallery-three" aria-label="The NectarFusions founders and first hive">
            <img
              className="nf-story-watermark-logo"
              src="/logo.png"
              alt=""
              aria-hidden="true"
            />

            <figure className="nf-story-photo nf-story-photo-founders">
              <img
                src="/nf-founders.png"
                alt="The NectarFusions founders wearing beekeeping suits and holding jars of honey"
              />
              <figcaption>Megan (Founder) &amp; Margaret (Co-Founder) of NectarFusions.</figcaption>
            </figure>
            <figure className="nf-story-photo nf-story-photo-primary">
              <img
                src="/nf-story-squirrel-house.png"
                alt="The original handmade squirrel house that became the first honeybee hive"
              />
              <figcaption>The little house the bees chose first.</figcaption>
            </figure>
            <figure className="nf-story-photo nf-story-photo-secondary">
              <img
                src="/nf-story-wild-hive.jpg"
                alt="Wild honeybees building comb inside the original wooden hive"
              />
              <figcaption>Inside the wild colony that started everything.</figcaption>
            </figure>

            <aside
              className="nf-story-family-statement"
              aria-label="A message from NectarFusions"
            >
              <div className="nf-story-family-kicker">
                Made with care, meant to be shared
              </div>

              <p>
                Made with{" "}
                <strong className="nf-family-word nf-family-word-gold">
                  care
                </strong>
                , meant to be{" "}
                <strong className="nf-family-word nf-family-word-blue">
                  shared
                </strong>
                . Bring it to the{" "}
                <strong className="nf-family-word nf-family-word-orange">
                  table
                </strong>
                , pass it around, and let an ordinary day taste like something
                worth{" "}
                <strong className="nf-family-word nf-family-word-blue">
                  remembering
                </strong>
                .
              </p>
            </aside>
          </div>

          <article className="nf-about-copy nf-story-copy">
            <div className="nf-modern-kicker">From hive to home</div>
            <h2>Our Story</h2>

            <p className="nf-story-opening">
              We didn&rsquo;t go looking for the bees.
              <br />
              <span className="nf-story-opening-second-line">
                They found us first.
              </span>
            </p>

            <p>
              Our first hive was supposed to be a squirrel house. It was a summer workshop project, built mostly
              for the pleasure of spending an afternoon together. The squirrels never claimed it. Over the years,
              nearly every other creature in Michigan did.
            </p>
            <p>Then a wild swarm moved in.</p>
            <p>
              That summer, our garden came alive. Zucchini and squash stretched past their rows. Pumpkins appeared
              faster than we could count them. The fruit trees bent under their own weight. Even a butternut squash
              and a zucchini found each other and made something no seed packet could have prepared us for.
            </p>
            <p>We stopped calling it luck and started keeping bees. Mother and daughter, one frame at a time.</p>
            <p>
              The first honey we pulled ruined us for the kind that comes in a plastic bear. But honey that good
              deserves better than a permanent spot at the back of the cupboard.
            </p>
            <p>That&rsquo;s how NectarFusions began.</p>
            <p>
              We started pairing Michigan honey with real ingredients to make flavors worth reaching for every day.
              Stirred into morning coffee. Drizzled over warm biscuits. Set next to a sharp cheese. Eaten straight
              off the spoon, if we&rsquo;re being honest.
            </p>
            <p>
              At the heart of every jar is carefully sourced Michigan honey, strained rather than filtered, so it
              keeps the character of the hive and the place it came from.
            </p>

          </article>
        </section>

        <section id="difference-quality" className="nf-difference-section nf-about-anchor">
          <div className="nf-difference-number">01</div>
          <div>
            <div className="nf-modern-kicker">Our standard</div>
            <h3>Our Commitment to Quality</h3>
            <p>
              At NectarFusions, we believe exceptional honey begins with exceptional ingredients and thoughtful
              craftsmanship. Every jar is carefully made with quality, transparency, and flavor at the heart of
              everything we do.
            </p>
          </div>
        </section>

        <section id="difference-raw" className="nf-difference-section nf-about-anchor">
          <div className="nf-difference-number">02</div>
          <div>
            <div className="nf-modern-kicker">Preserving what matters</div>
            <h3>Raw &amp; Unfiltered</h3>
            <p>
              We start with raw honey that is gently strained—not finely filtered—to remove natural wax and debris
              while preserving its natural character and fine local pollen.
            </p>
            <p>
              Our Smoked Applewood variety is gently warmed during its smoking process to develop its distinctive
              wood-smoked flavor.
            </p>
          </div>
        </section>

        <section id="difference-ingredients" className="nf-difference-section nf-about-anchor">
          <div className="nf-difference-number">03</div>
          <div>
            <div className="nf-modern-kicker">Nothing artificial</div>
            <h3>Real Ingredients</h3>
            <p>
              Every NectarFusions infusion is made with real fruits, herbs, spices, peppers, coffee, and
              vanilla—never artificial flavors, colors, preservatives, or syrups.
            </p>
          </div>
        </section>

        <section id="difference-small-batch" className="nf-difference-section nf-about-anchor">
          <div className="nf-difference-number">04</div>
          <div>
            <div className="nf-modern-kicker">Made with intention</div>
            <h3>Small-Batch Crafted</h3>
            <p>
              Each batch is carefully handcrafted in small quantities, allowing us to focus on consistency,
              quality, and exceptional flavor in every jar.
            </p>
          </div>
        </section>

        <section id="difference-michigan" className="nf-difference-section nf-about-anchor">
          <div className="nf-difference-number">05</div>
          <div>
            <div className="nf-modern-kicker">Rooted locally</div>
            <h3>Proudly Made in Michigan</h3>
            <p>
              NectarFusions is proudly handcrafted in Coleman, Michigan using locally sourced raw honey whenever
              possible. Supporting local beekeepers and our Michigan community is an important part of who we are.
            </p>
          </div>
        </section>

        <section id="difference-safety" className="nf-difference-section nf-about-anchor">
          <div className="nf-difference-number">06</div>
          <div>
            <div className="nf-modern-kicker">Crafted responsibly</div>
            <h3>Produced in a Licensed Food Establishment</h3>
            <p>
              Every jar is produced in a Michigan food establishment licensed by the Michigan Department of
              Agriculture &amp; Rural Development (MDARD) and crafted in accordance with Michigan food safety
              regulations.
            </p>
          </div>
        </section>

        <section id="difference-flavor" className="nf-difference-section nf-difference-final nf-about-anchor">
          <div className="nf-difference-number">07</div>
          <div>
            <div className="nf-modern-kicker">Made to be remembered</div>
            <h3>Flavor Without Compromise</h3>
            <p>
              Our goal has always been simple: create bold, unforgettable infused honey using real ingredients
              while preserving the integrity of the honey itself.
            </p>
            <p>
              Whether you&rsquo;re drizzling it over biscuits, pairing it with cheese, glazing meats, sweetening tea,
              or adding a kick to your favorite recipes, every jar is crafted to bring something truly unique to
              the table.
            </p>
            <button className="nf-modern-primary" onClick={onBack}>Shop the honey</button>
          </div>
        </section>
      </main>


    </div>
  );
}
function Policy({ Header, onBack, shipOver, shipFlatFee, minutes }) {
  return (
    <div className="nf"><style>{CSS}
</style>
      <Header title="POLICIES" right={<button className="btn ghost nf-back-to-shop" onClick={onBack}>Back to shop</button>} />
      <div className="nf-wrap pol" style={{ paddingTop: 26 }}>
        <div className="card" style={{ padding: 18, marginBottom: 12, borderColor: c.amber }}>
          <h2>RETURNS &amp; REFUNDS</h2>
          <p><strong>All sales are final.</strong> Honey is a food product — once a jar leaves our hands we can&rsquo;t resell it, so we don&rsquo;t take returns or exchanges for a change of mind.</p>
          <p><strong>The one exception: if we got it wrong.</strong> Wrong flavor, wrong size, a jar missing, or glass that arrived broken — that&rsquo;s on us.</p>
          <p>Text or email a photo within <strong>7 days</strong>. We&rsquo;ll replace it or refund it, your choice. Keep the jar.</p>
        </div>

        <div className="card" style={{ padding: 18, marginBottom: 12 }}>
          <h2>MARKET PICKUP &amp; NO-SHOWS</h2>
          <p>Free, no minimum. Show your <strong>order number</strong> at the table and your jars are bagged and waiting. Pay when you arrive.</p>
          <p>Those jars come off the shelf and ride to the market with us — nobody else can buy them. So if you can&rsquo;t make it, just tell us. We&rsquo;ll hold them for the next one.</p>
          <p><strong>Miss two pickups in a row without a word</strong> and we&rsquo;ll return the honey to stock and flag your account. After that, market orders need to be prepaid before we pack them. One text clears it.</p>
        </div>

        <div className="card" style={{ padding: 18, marginBottom: 12 }}>
          <h2>CANCELLATIONS</h2>
          <p>Cancel free for <strong>{minutes} minutes</strong> after you order, from your confirmation screen. After that we&rsquo;ve started packing.</p>
          <p>Need a change later? Call or text. We&rsquo;d rather sort it out than argue about it.</p>
        </div>

        <div className="card" style={{ padding: 18, marginBottom: 12 }}>
          <h2>LOCAL DELIVERY</h2>
          <p>Your ZIP tells you which zone you&rsquo;re in, what it costs, and which days we run — right at checkout.</p>
          <p><strong>Contactless is standard.</strong> Name a safe, shaded spot in the order notes. In summer we keep your jars out of direct sun.</p>
          <p>Please allow a 30–60 minute window. Routes and traffic vary, and we&rsquo;d rather be honest than late.</p>
        </div>

        <div className="card" style={{ padding: 18, marginBottom: 12, borderColor: c.sky }}>
          <h2>SHIPPING IN MICHIGAN</h2>
          <p><strong>{money(shipFlatFee)} flat-rate shipping</strong> anywhere in Michigan on orders under {money(shipOver)}. No minimum order. Orders of <strong>{money(shipOver)} or more ship free.</strong></p>
          <p>Wedding favors, corporate gifts, a case for your café — email us and we&rsquo;ll quote you directly.</p>
          <p><strong>Custom labels on orders:</strong> please contact <a href="mailto:info@nectar-fusions.com" style={{ color: c.sky, fontWeight: 700 }}>info@nectar-fusions.com</a>.</p>
        </div>

        <div className="card" style={{ padding: 18, marginBottom: 12 }}>
          <h2>THE HONEY CLUB</h2>
          <p><strong>Members pay shelf price.</strong> We don&rsquo;t mark the honey down — we make everything around it free: local delivery with no minimum, a bonus jar every third box, first pick of seasonal flavors.</p>
          <p><strong>Your price is locked</strong> at whatever you joined at. Billed through Square. Skip or cancel any time.</p>
        </div>

        <div className="card" style={{ padding: 18, marginBottom: 12 }}>
          <h2>CRYSTALLIZED HONEY IS NOT A DEFECT</h2>
          <p>Cloudy or grainy honey has <strong>crystallized</strong> — proof it&rsquo;s real raw honey, not a syrup blend.</p>
          <p>Set the sealed jar in warm — not boiling — water for 10 to 15 minutes and stir. Never microwave it.</p>
        </div>

        <div className="card" style={{ padding: 18, marginBottom: 12, borderColor: c.red }}>
          <h2>A NOTE ON RAW HONEY</h2>
          <p><strong>Never feed honey to infants under one year old.</strong> Raw honey can carry spores an infant&rsquo;s system isn&rsquo;t developed enough to handle. That&rsquo;s true of all honey, everywhere.</p>
          <p>Some flavors are infused with peppers, citrus, or spices. If you have allergies, ask before you order.</p>
        </div>

        <div className="card" style={{ padding: 18, marginBottom: 34, background: "#FBF7F1" }}>
          <h2>QUESTIONS?</h2>
          <p>We read every message ourselves.<br /><strong>{CONTACT.phone}</strong><br /><strong>{CONTACT.email}</strong></p>
        </div>
      </div>
    </div>
  );
}
