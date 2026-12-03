import { useState } from "react";
import "./GiftsPage.css";

const EMAIL = "info@nectar-fusions.com";

function giftEmail(subject, details) {
  const query = new URLSearchParams({
    subject: "NectarFusions | " + subject,
    body: "Hi NectarFusions,\n\nI'm interested in " + details + ".\n\nName:\nPreferred quantity:\nNeeded by:\nPickup, local delivery, or shipping:\nAdditional details:\n\nThank you!",
  });
  return "mailto:" + EMAIL + "?" + query.toString();
}

const giftProducts = [
  {
    key: "bear6",
    title: "6 oz Glass Honey Bear",
    eyebrow: "A thoughtful little gift • Choose your flavor",
    price: "$16.00",
    copy: "A sweet little taste of Michigan for stockings, holiday hosts, teachers, and honey lovers. Choose classic raw Michigan honey or festive cranberry-infused honey in the same giftable glass bear.",
    image: "/images/gifts/honey-bear-6oz.jpg",
    alt: "6 oz glass honey bear packaging with metallic lid; honey color varies by selected flavor",
  },
];

// These keys are the existing flavor-specific inventory records in App.jsx.
// Do not merge their stock counts: 6 oz raw and cranberry are separate products.
const sixOunceFlavors = [
  { key: "bear6", label: "Raw Michigan Honey" },
  { key: "bear6cranberry", label: "Cranberry Infused Honey" },
];

// nf-6oz-gallery-v1: Flavor-specific photos, optional gift photos, opt-in animated 360° perspectives.
// Presentation only: onAddGift still receives the exact flavor-specific inventory key.
const sixOunceGallery = {
  bear6: {
    label: "Raw Michigan Honey",
    plain: "/images/gifts/honey-bear-6oz-raw.jpg",
    gift: "/images/gifts/honey-bear-6oz-raw-gift.jpg",
    spin: "/images/gifts/honey-bear-6oz-raw-360.gif",
    spinPreview: "/images/gifts/honey-bear-6oz-raw-360-preview.jpg",
  },
  bear6cranberry: {
    label: "Cranberry Infused Honey",
    plain: "/images/gifts/honey-bear-6oz-cranberry.jpg",
    gift: "/images/gifts/honey-bear-6oz-cranberry-gift.jpg",
    spin: "/images/gifts/honey-bear-6oz-cranberry-360.gif",
    spinPreview: "/images/gifts/honey-bear-6oz-cranberry-360-preview.jpg",
  },
};

function GiftTabs({ mode }) {
  const links = [
    ["overview", "/gifts", "All Gifts"],
    ["holiday", "/gifts/holiday", "Holiday Gifts"],
    ["business", "/gifts/business", "Business & Private Label"],
  ];
  return (
    <nav className="nf-gifts-tabs" aria-label="Gift collections">
      {links.map(([id, href, label]) => (
        <a key={id} href={href} aria-current={mode === id ? "page" : undefined} className={mode === id ? "current" : ""}>{label}</a>
      ))}
    </nav>
  );
}

// Use the original individual product photographs, not a cropped contact sheet.
const bearPhotos = {
  Red: {front:"/images/gifts/bear13-red-front.webp",back:"/images/gifts/bear13-red-back.webp"},
  Green: {front:"/images/gifts/bear13-green-front.webp",back:"/images/gifts/bear13-green-back.webp"},
};
const bearColors = {White:"#F7F3E9",Gold:"#C6A052",Red:"#B81D32",Green:"#086D43"};
function HolidayBearCard({onAddGift,giftInventory}) {
  const [mug,setMug] = useState("Red");
  const [bow,setBow] = useState("White");
  const [ribbon,setRibbon] = useState("Red");
  const [angle,setAngle] = useState("front");
  const stock=giftInventory?.bear13;
  const ready=Boolean(mug && bow && ribbon && stock?.available && Number(stock.price)===35);
  const chooseMug=color=>{setMug(color);setAngle("front");};
  return <article className="nf-gifts-featured-card nf-holiday-bear-card">
    <div className="nf-bear-gallery">
      <div className="nf-bear-main-image">
        <img src={bearPhotos[mug][angle]} alt={`13 oz raw Michigan honey bear in a ${mug.toLowerCase()} holiday mug, ${angle} view`} width="1056" height="1408" decoding="async"/>
      </div>
      <div className="nf-bear-angle-toggle" role="group" aria-label="Product photo view">
        {["front","back"].map(view=><button key={view} type="button" aria-pressed={angle===view} onClick={()=>setAngle(view)}>{view==="front"?"Front view":"Back view"}</button>)}
      </div>
      <p className="nf-bear-photo-caption">Product photos show example wrapping. Your chosen bow and ribbon colors will be used.</p>
    </div>
    <div className="nf-gifts-featured-copy nf-bear-purchase">
      <h3>13 oz Holiday Bear Gift Set</h3>
      <strong className="nf-gifts-price">$35.00</strong>
      <p className="nf-bear-description">Raw Michigan honey in a glass bear, tucked into a festive mug and beautifully wrapped. Ready to gift.</p>
      <fieldset className="nf-gift-choices nf-bear-options nf-bear-mug-options">
        <legend>Choose your mug</legend>
        <div>{["Red","Green"].map(color=><button key={color} type="button" aria-pressed={mug===color} onClick={()=>chooseMug(color)}><img src={bearPhotos[color].front} alt="" width="1056" height="1408" loading="lazy"/><span>{color} mug</span></button>)}</div>
      </fieldset>
      {[["bow","Choose your bow",["White","Gold","Red","Green"],bow,setBow],["ribbon","Choose your ribbon",["Red","Gold"],ribbon,setRibbon]].map(([kind,heading,options,value,setValue])=><fieldset key={kind} className={`nf-gift-choices nf-bear-options nf-bear-swatches nf-bear-${kind}-options`}>
        <legend>{heading}</legend><div>{options.map(color=><button key={color} type="button" aria-pressed={value===color} onClick={()=>setValue(color)}><span aria-hidden="true" className="nf-bear-swatch" style={{backgroundColor:bearColors[color]}}/><span>{color}</span></button>)}</div>
      </fieldset>)}
      <div className="nf-bear-buy">
        <button type="button" className="nf-gifts-primary" disabled={!ready} onClick={()=>onAddGift?.("bear13",{bearMug:mug,bearBow:bow,bearRibbon:ribbon})}>
          {!stock?.available?"Currently unavailable":!ready?"Price unavailable":"Add to cart · $35.00"}
        </button>
        {stock?.available&&<small className="nf-gifts-stock-note">{stock.remaining} available</small>}
      </div>
    </div>
  </article>;
}

function GiftCards({ size, onAddGift, giftInventory }) {
  const [sixOunceFlavor, setSixOunceFlavor] = useState("bear6");
  const [sixOunceView, setSixOunceView] = useState("photo");
  const [flavorChoicesOpen, setFlavorChoicesOpen] = useState(false);
  const [giftSettings, setGiftSettings] = useState({ bear6: { enabled: false } });
  const updateGiftSetting = (key, changes) => {
    setGiftSettings((current) => ({
      ...current,
      [key]: { ...current[key], ...changes },
    }));
  };

  return (
    <>
      <div className="nf-gifts-featured-grid">
        {giftProducts.filter((item) => item.key === size).map((item) => {
          const needsFlavorChoice = item.key === "bear6";
          const chosenKey = needsFlavorChoice ? sixOunceFlavor : item.key;
          const state = chosenKey ? giftInventory?.[chosenKey] : null;
          const available = state?.available === true;
          const standardPrice = needsFlavorChoice
            ? (giftInventory?.bear6?.price ?? giftInventory?.bear6cranberry?.price)
            : giftInventory?.bear13?.price;
          const price = typeof standardPrice === "number"
            ? `$${standardPrice.toFixed(2)}`
            : item.price;
          const selectedFlavor = sixOunceFlavors.find((flavor) => flavor.key === sixOunceFlavor);
          const gift = giftSettings[item.key];
          const boxed = needsFlavorChoice && gift.enabled;
          const giftDetailsReady = true;
          const gallery = needsFlavorChoice ? sixOunceGallery[chosenKey] : null;
          const mainPhoto = boxed ? "/images/gifts/6oz-holiday-box.webp" : gallery ? (gift.enabled ? gallery.gift : gallery.plain) : item.image;
          const insideBox = boxed && sixOunceView === "inside";
          const insidePhoto = "/images/gifts/6oz-inside-box.webp";
          const shownImage = insideBox ? insidePhoto : gallery && sixOunceView === "360" ? gallery.spin : mainPhoto;
          const shownAlt = insideBox ? "A glass honey bear and wooden dipper nestled inside the open holiday gift box" : boxed && sixOunceView === "photo" ? "Glass honey bear with a wooden honey dipper and red and white holiday gift box" : gallery
            ? (sixOunceView === "360"
              ? `360-degree rotating view of the 6 oz ${gallery.label} bear jar without gift packaging`
              : `6 oz ${gallery.label} bear ${gift.enabled ? "wrapped as a gift with a honey dipper" : "without gift wrapping"}`)
            : item.alt;

          return (
            <article key={item.key} className="nf-gifts-featured-card">
              <div className="nf-gifts-featured-media">
                <div className="nf-gifts-featured-image">
                  <img loading="lazy" src={shownImage} alt={shownAlt} />
                </div>
                {gallery && (
                  <div className="nf-gifts-image-views" role="group" aria-label={`6 oz ${gallery.label} image perspectives`}>
                    <button type="button" className={sixOunceView === "photo" ? "selected" : ""}
                      aria-pressed={sixOunceView === "photo"} onClick={() => setSixOunceView("photo")}
                      aria-label={`Show ${gift.enabled ? "wrapped gift" : "plain jar"} photo of ${gallery.label}`}>
                      <img src={mainPhoto} loading="lazy" alt="" />
                      <span>{gift.enabled ? "Gift photo" : "Product photo"}</span>
                    </button>
                    {boxed && (
                      <button type="button" className={insideBox ? "selected" : ""}
                        aria-pressed={insideBox} onClick={() => setSixOunceView("inside")}>
                        <img src={insidePhoto} loading="lazy" alt="" />
                        <span>Inside the box</span>
                      </button>
                    )}
                    <button type="button" className={sixOunceView === "360" ? "selected" : ""}
                      aria-pressed={sixOunceView === "360"} onClick={() => setSixOunceView("360")}
                      aria-label={`Play 360-degree rotating view of the ${gallery.label} bear`}>
                      <img src={gallery.spinPreview} loading="lazy" alt="" />
                      <span>360° view</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="nf-gifts-featured-copy">
                <h3>{item.title}</h3>
                <strong className="nf-gifts-price">{boxed ? "$28.99" : price}</strong>

                {needsFlavorChoice && (
                  <div className="nf-gifts-flavor-picker">
                    <button
                      type="button"
                      className="nf-gifts-flavor-trigger"
                      aria-expanded={flavorChoicesOpen}
                      aria-controls="nf-gift-six-ounce-flavors"
                      onClick={() => setFlavorChoicesOpen((open) => !open)}
                    >
                      <span>
                        <span className="nf-gifts-flavor-trigger-caption">Choose Flavor</span>
                        <strong>{selectedFlavor?.label || "Select a honey flavor"}</strong>
                      </span>
                      <span className="nf-gifts-flavor-chevron" aria-hidden="true">⌄</span>
                    </button>
                    <div
                      id="nf-gift-six-ounce-flavors"
                      className="nf-gifts-flavor-options"
                      role="group"
                      aria-label="6 oz honey bear flavors"
                      hidden={!flavorChoicesOpen}
                    >
                      {sixOunceFlavors.map((flavor) => {
                        const flavorStock = giftInventory?.[flavor.key];
                        return (
                          <button
                            key={flavor.key}
                            type="button"
                            className={`nf-gifts-flavor-option ${sixOunceFlavor === flavor.key ? "selected" : ""}`}
                            aria-pressed={sixOunceFlavor === flavor.key}
                            onClick={() => {
                              setSixOunceFlavor(flavor.key);
                              setSixOunceView("photo");
                              setFlavorChoicesOpen(false);
                            }}
                          >
                            <span>{flavor.label}</span>
                            <small>{flavorStock?.available ? `${flavorStock.remaining} available` : "Currently unavailable"}</small>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="nf-gifts-make-gift">
                  <label className="nf-gifts-make-gift-toggle">
                    <input
                      type="checkbox"
                      checked={gift.enabled}
                      onChange={(event) => {
                        updateGiftSetting(item.key, { enabled: event.target.checked });
                        if (needsFlavorChoice) setSixOunceView("photo");
                      }}
                    />
                    <span>
                      <strong>{needsFlavorChoice ? "Make it a gift for free shipping!" : "Make it a gift"}</strong>
                      <small>{needsFlavorChoice ? "$28.99 with a gift box, wooden honey dipper and free Michigan shipping." : "Includes gift packaging"}</small>
                    </span>
                  </label>

                </div>

                <button
                  type="button"
                  className="nf-gifts-primary"
                  disabled={!chosenKey || !available || !giftDetailsReady}
                  onClick={() => onAddGift?.(chosenKey, gift.enabled ? { giftWrap: true, boxed } : { giftWrap: false })}
                  aria-label={needsFlavorChoice
                    ? `Add 6 oz ${selectedFlavor?.label || "honey"} bear to cart`
                    : `Add ${item.title} to cart`}
                >
                  {!chosenKey ? "Choose Flavor First" : available ? "Add to Cart →" : "Currently Unavailable"}
                </button>
                {available && <small className="nf-gifts-stock-note">{state.remaining} available</small>}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

const holidayTin = {
  name: "Holiday Honey Assortment",
  flavors: "Cinnamon, Lemon, Madagascar Vanilla, and Original Raw Michigan Honey.",
};

const tinDesignKeys = {
  "Red Tartan": "gift-tin-red-tartan",
  "Winter Holly": "gift-tin-winter-holly",
  "Candy Cane Green": "gift-tin-candy-cane-green",
};
const tinDesignPhotos = {
  "Red Tartan": "/images/gifts/tin-red-tartan.webp",
  "Winter Holly": "/images/gifts/tin-holly-christmas.webp",
  "Candy Cane Green": "/images/gifts/tin-candy-cane.webp",
};

function GiftChoices({ label, options, value, onChange, photos }) {
  return (
    <fieldset className={photos ? "nf-gift-choices nf-photo-choices" : "nf-gift-choices"}>
      <legend>{label}</legend>
      <div>
        {options.map(([key, name]) => (
          <button type="button" key={key} aria-pressed={value === key} onClick={() => onChange(key)}>
            {photos && <img src={photos[key]} alt="" />}
            <span>{name}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function BearPairGallery() {
  const photos = [
    { label: "Inside the box", file: "holiday-gift-banner.webp", alt: "Raw and cranberry honey bears packed beside a wooden dipper inside the holiday gift box" },
    { label: "Bear close-up", file: "raw-cranberry-bears.webp", alt: "Two glass honey bears and a wooden dipper displayed on the striped gift box with a red bow" },
  ];
  const [selected, setSelected] = useState(0);
  return <div className="nf-gifts-featured-media">
    <div className="nf-gifts-featured-image"><img src={"/images/gifts/" + photos[selected].file} alt={photos[selected].alt} /></div>
    <div className="nf-gifts-image-views" role="group" aria-label="Bundle photos">
      {photos.map((photo, index) => <button type="button" key={photo.file} aria-pressed={selected === index}
        className={selected === index ? "selected" : ""} onClick={() => setSelected(index)}>
        <img src={"/images/gifts/" + photo.file} alt="" /><span>{photo.label}</span>
      </button>)}
    </div>
  </div>;
}

const snowGlobeDesigns = [
  ["snowman","Snowman"],["gingerbread","Gingerbread"],["dog","Christmas Dog"],["santa","Santa"],["nutcracker","Nutcracker"],
];
const snowGlobeCards = [
  ["peace","Peace","webp"],["christmas","Merry Christmas","webp"],["bright","Merry and Bright","webp"],["gold-bow","Gold Bow","jpeg"],
];
function SnowGlobeGift({onAddGift,giftInventory}) {
  const [globe,setGlobe]=useState("");
  const [card,setCard]=useState("");
  const [view,setView]=useState("complete");
  const stock=giftInventory?.["gift-globe-"+globe];
  const hasStock=snowGlobeDesigns.some(([id])=>giftInventory?.["gift-globe-"+id]?.available);
  const ready=Boolean(globe&&card&&stock?.available&&Number(stock.price)===20);
  return <article className="nf-gifts-featured-card nf-holiday-bear-card nf-snow-globe-card">
    <div className="nf-bear-gallery">
      <div className="nf-globe-main-image"><img src={view==="jar"?"/images/gifts/globe-jar.webp":"/images/gifts/globe-complete.webp"} alt={view==="jar"?"5.5 oz glass hexagon jar of honey":"Wrapped honey gift with a snow globe and holiday card"} width="1254" height="1254"/></div>
      <div className="nf-bear-angle-toggle" role="group" aria-label="Product gallery">
        {[["complete","Gift set"],["jar","Honey jar"]].map(([id,label])=><button key={id} type="button" aria-pressed={view===id} onClick={()=>setView(id)}>{label}</button>)}
      </div>
      <p className="nf-bear-photo-caption">Gift photo shows the gingerbread globe and gold bow card. Choose your own designs below.</p>
    </div>
    <div className="nf-gifts-featured-copy nf-bear-purchase">
      <h3>5.5 oz Snow Globe Honey Gift</h3><strong className="nf-gifts-price">$20.00</strong>
      <div className="nf-globe-shipping">Free Michigan shipping</div>
      <p className="nf-bear-description">One 5.5 oz glass hexagon jar of raw Michigan honey, a festive snow globe and your chosen card, beautifully wrapped and ready to gift.</p>
      <fieldset className="nf-gift-choices nf-globe-options"><legend>Choose your snow globe</legend><div>
        {snowGlobeDesigns.map(([id,label])=>{const item=giftInventory?.["gift-globe-"+id];return <button key={id} type="button" aria-pressed={globe===id} onClick={()=>setGlobe(id)}><img src={`/images/gifts/globe-${id}.webp`} alt="" width="1254" height="1254" loading="lazy"/><span>{label}</span>{hasStock&&!item?.available&&<small>Unavailable</small>}</button>})}
      </div></fieldset>
      <fieldset className="nf-gift-choices nf-globe-options"><legend>Choose your card</legend><div>
        {snowGlobeCards.map(([id,label,ext])=><button key={id} type="button" aria-pressed={card===label} onClick={()=>setCard(label)}><img src={`/images/gifts/globe-${id}.${ext}`} alt="" width="1254" height="1254" loading="lazy"/><span>{label}</span></button>)}
      </div></fieldset>
      <div className="nf-bear-buy"><button type="button" className="nf-gifts-primary" disabled={!ready} onClick={()=>onAddGift?.("gift-globe-"+globe,{globeCard:card})}>{!hasStock?"Currently unavailable":!globe||!card?"Choose your globe and card":!stock?.available?"Design unavailable":ready?"Add to cart · $20.00":"Price unavailable"}</button>
      {stock?.available&&<small className="nf-gifts-stock-note">{stock.remaining} available in selected design</small>}</div>
    </div>
  </article>;
}

function GiftPicker({ onAddGift, giftInventory }) {
  const [container, setContainer] = useState("");
  const [tinDesign, setTinDesign] = useState("");
  const [category, setCategory] = useState("");
  const [selection, setSelection] = useState("");
  const [bearOption, setBearOption] = useState("single");
  const pairAvailable = giftInventory?.bear6?.available && giftInventory?.bear6cranberry?.available;
  const tin = holidayTin;
  const tinKey = tinDesignKeys[tinDesign];
  const tinStock = giftInventory?.[tinKey];
  return (
    <section className="nf-gift-picker">
      <h1>A Little Piece of Michigan.<br /><em>A Whole Lot of Honey.</em></h1>
      <GiftChoices label="Choose a gift"
        photos={{ bears: "/images/gifts/holiday-gift-banner.webp", tins: "/images/gifts/holiday-tin-selection.webp", globes: "/images/gifts/globe-complete.webp" }}
        options={[[ "bears", "Holiday Bears" ], [ "tins", "Gift Tins" ], ["globes", "Snow Globe Honey Gifts" ]]}
        value={category} onChange={(next) => {
          if (next !== category) { setCategory(next); setContainer(""); setTinDesign(""); setSelection(""); setBearOption("single"); }
        }} />
      {category === "bears" && <>
        <GiftChoices label="Choose a size" options={[[ "bear6", "6 oz" ], [ "bear13", "13 oz" ]]}
          value={selection} onChange={(next) => { setSelection(next); setBearOption("single"); }} />
        {selection === "bear6" && <GiftChoices label="Choose an option"
          options={[[ "single", "Single bear" ], [ "pair", "Raw + Cranberry Bundle" ]]}
          value={bearOption} onChange={setBearOption} />}
        {selection === "bear6" && bearOption === "pair" ? (
          <article className="nf-gifts-featured-card">
            <BearPairGallery />
            <div className="nf-gifts-featured-copy">
              <h3>Raw + Cranberry Bear Bundle</h3>
              <strong className="nf-gifts-price">$38.99</strong>
              <p>One 6 oz raw Michigan honey bear and one 6 oz cranberry infused honey bear. Free Michigan shipping.</p>
              <button type="button" className="nf-gifts-primary" disabled={!pairAvailable}
                onClick={() => onAddGift?.("bearPair")}>{pairAvailable ? "Add bundle to cart" : "Currently unavailable"}</button>
            </div>
          </article>
        ) : selection === "bear13" ? <HolidayBearCard onAddGift={onAddGift} giftInventory={giftInventory}/> : selection && <GiftCards key={selection} size={selection} onAddGift={onAddGift} giftInventory={giftInventory} />}
      </>}
      {category === "globes" && <SnowGlobeGift onAddGift={onAddGift} giftInventory={giftInventory}/>}
      {category === "tins" && <>
        <article className="nf-gift-tin-detail">
          <h2>{tin.name}</h2>
          <strong className="nf-gifts-price">$30.00</strong>
          <p>{tin.flavors}</p>
          <p>Includes one wooden honey dipper. Free Michigan shipping.</p>
          <div className="nf-tin-designs">
            <GiftChoices label="Choose your tin design" photos={tinDesignPhotos}
              options={Object.keys(tinDesignPhotos).map(name => [name, name])}
              value={tinDesign} onChange={setTinDesign} />
          </div>
          {tinDesign && <div className="nf-tin-designs"><GiftChoices label="Choose your honey containers"
            photos={{ "2 oz glass hexagon jars": "/images/gifts/tin-glass-hexagons.webp", "2 oz plastic bears": "/images/gifts/tin-plastic-bears.webp" }}
            options={[["2 oz glass hexagon jars", "2 oz glass hexagon jars"], ["2 oz plastic bears", "2 oz plastic bears"]]}
            value={container} onChange={setContainer} /></div>}
          {tinDesign && container && (
            <div style={{display:"grid",gap:8,marginTop:16}}>
              <p role="status" style={{margin:0,fontSize:13}}>{tinStock?.available ? `${tinStock.remaining} available · Free Michigan shipping` : "Currently unavailable"}</p>
              <button type="button" className="nf-gifts-primary" disabled={!tinStock?.available}
                onClick={() => onAddGift?.(tinKey, {tinAssortment:tin.name,tinContainer:container})}>
                {tinStock?.available ? "Add to cart · $30.00" : "Sold out"}
              </button>
            </div>
          )}
        </article>
      </>}
    </section>
  );
}

function BusinessOptions({ onBusinessApply }) {
  return (
    <>
      <section className="nf-gifts-section" aria-labelledby="gift-business-options">
        <div className="nf-gifts-section-title">
          <div className="nf-gifts-eyebrow">Made for meaningful connections</div>
          <h2 id="gift-business-options">Your Brand. Our Honey.</h2>
          <p>From thoughtful client gifts to custom-branded honey, start with the option that fits your business.</p>
        </div>
        <div className="nf-gifts-business-grid">
          <article>
            <span className="nf-gifts-option-icon" aria-hidden="true">✦</span>
            <h3>Corporate & Client Gifts</h3>
            <p>Gift sets and honey favors for customers, teams, events, and appreciation.</p>
            <a href={giftEmail("Corporate Honey Gifts", "honey gifts for a business or organization")}>Ask about business gifting →</a>
          </article>
          <article>
            <span className="nf-gifts-option-icon" aria-hidden="true">◇</span>
            <h3>Custom Labels</h3>
            <p>Explore the possibility of adding your event, business, or occasion to the presentation.</p>
            <a href={giftEmail("Custom-Label Honey", "custom labels on honey gifts")}>Discuss custom labels →</a>
          </article>
          <article>
            <span className="nf-gifts-option-icon" aria-hidden="true">✳</span>
            <h3>Private Label Honey</h3>
            <p>Looking for honey sold under your own brand? Tell us about your vision, quantities, and timeline.</p>
            <a href={giftEmail("Private-Label Honey Inquiry", "a private-label honey project for my business")}>Explore private label →</a>
          </article>
        </div>
      </section>
      <section className="nf-gifts-business-banner">
        <div>
          <div className="nf-gifts-eyebrow">Businesses and organizations</div>
          <h2>Let's make something sweet together.</h2>
          <p>Our existing Partner program handles business gifting applications. Private-label and custom-branding projects are quoted individually, subject to feasibility and labeling requirements.</p>
        </div>
        <button type="button" onClick={onBusinessApply} className="nf-gifts-primary">Start a Business Gifting Application →</button>
      </section>
    </>
  );
}

export function GiftsHomepageFeature({ onHoliday, onBusiness }) {
  return (
    <section className="nf-gifts-home-banner nf-wrap" aria-labelledby="nf-gift-home-heading">
      <div className="nf-gifts-home-copy">
        <div className="nf-gifts-eyebrow">The NectarFusions gift collection · Holiday 2026</div>
        <h2 id="nf-gift-home-heading">A little honey.<br /><em>A lot of happiness.</em></h2>
        <div className="nf-gifts-home-actions">
          <button type="button" className="nf-gifts-primary" onClick={onHoliday}>Gifts</button>
          <button type="button" className="nf-gifts-quiet" onClick={onBusiness}>White Labels</button>
        </div>
      </div>
      <img src="/images/gifts/holiday-gift-banner.webp" alt="Two glass honey bears and a wooden dipper nestled in a red and white holiday gift box" />
    </section>
  );
}

export default function GiftsPage({ mode = "overview", Header, styles, onShop, onAddGift, giftInventory, onBusinessApply }) {
  const isBusiness = mode === "business";
  return (
    <div className={isBusiness ? "nf nf-gifts-page" : "nf nf-gifts-page nf-gift-shopping"}>
      <style>{styles}</style>
      <Header title="NECTARFUSIONS GIFTS" right={<button type="button" className="btn ghost nf-back-to-shop" onClick={onShop}>Back to shop</button>} />
      <main className="nf-wrap nf-gifts-main">
        {isBusiness && <GiftTabs mode={mode} />}
        {isBusiness ? (
          <section className="nf-gifts-hero nf-gifts-hero-business">
            <div className="nf-gifts-hero-copy">
              <div className="nf-gifts-eyebrow">Business gifting & private label</div>
              <h1>Good Honey.<br /><em>Your Signature.</em></h1>
              <p>Thoughtful gifts for your clients and team. Custom labels and private-label conversations for brands that want something different.</p>
              <a href={giftEmail("Private-Label & Business Gifting", "a custom-branded business honey project")} className="nf-gifts-primary">Tell us what you're planning →</a>
            </div>
            <img src="/images/partner-gift-hexagonal.jpg" alt="NectarFusions honey in giftable packaging" />
          </section>
        ) : (
          <GiftPicker onAddGift={onAddGift} giftInventory={giftInventory} />
        )}
        {isBusiness && <BusinessOptions onBusinessApply={onBusinessApply} />}
        {isBusiness && <footer className="nf-gifts-footer">
          <p>Have something special in mind? <a href={giftEmail("Custom Gift Inquiry", "a custom honey gift")}>Tell us what you have in mind.</a></p>
          <button type="button" onClick={onShop}>← Back to NectarFusions Honey</button>
        </footer>}
      </main>
    </div>
  );
}
