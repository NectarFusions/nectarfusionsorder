import { useId, useRef } from "react";
import { getFlavorNutrition } from "../lib/flavorNutrition.mjs";
import "./FlavorNutritionInfo.css";

export default function FlavorNutritionInfo({ name, inline = false }) {
  const dialogRef = useRef(null);
  const buttonRef = useRef(null);
  const titleId = useId();
  const info = getFlavorNutrition(name);
  const nutrition = info?.nutrition;
  const open = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  };
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`nf-nutrition-trigger${inline ? " nf-nutrition-trigger-inline" : ""}`}
        aria-label={`Ingredients and nutrition for ${name}`}
        title="Ingredients & nutrition"
        onClick={open}
      >
        <span aria-hidden="true">i</span>
      </button>
      <dialog
        ref={dialogRef}
        className="nf-nutrition-dialog"
        aria-labelledby={titleId}
        onClick={(event) => {
          event.stopPropagation();
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
        onClose={() => buttonRef.current?.focus({ preventScroll: true })}
      >
        <div className="nf-nutrition-panel">
          <div className="nf-nutrition-header">
            <h2 id={titleId}>{name}</h2>
            <button type="button" className="nf-nutrition-close" aria-label="Close nutrition information"
              onClick={() => dialogRef.current?.close()}>×</button>
          </div>
          {info ? <>
            <section className="nf-nutrition-ingredients">
              <h3>Ingredients</h3>
              <p>{info.ingredients}</p>
              {info.detail && <p className="nf-nutrition-note">{info.detail}</p>}
            </section>
            <section className="nf-nutrition-facts" aria-label="Nutrition Facts">
              <h3>Nutrition Facts</h3>
              <p>Serving size <strong>{nutrition.serving}</strong></p>
              <div className="nf-nutrition-calories"><strong>Calories</strong><strong>{nutrition.calories}</strong></div>
              <div className="nf-nutrition-dv">% Daily Value*</div>
              <dl>
                <div><dt><strong>Total Fat</strong> {nutrition.fat}</dt><dd>0%</dd></div>
                <div><dt><strong>Sodium</strong> {nutrition.sodium}</dt><dd>0%</dd></div>
                <div><dt><strong>Total Carbohydrate</strong> {nutrition.carbohydrate}</dt><dd>6%</dd></div>
                <div><dt>Total Sugars {nutrition.sugars}</dt><dd></dd></div>
                <div><dt><strong>Protein</strong> {nutrition.protein}</dt><dd></dd></div>
              </dl>
              <p className="nf-nutrition-footnote">One serving adds 17 g of sugar to your diet and represents 34% of the Daily Value for added sugars.</p>
              <p className="nf-nutrition-footnote">Not a significant source of saturated fat, trans fat, cholesterol, dietary fiber, vitamin D, calcium, iron or potassium. *DV = Daily Value.</p>
            </section>
            <p className="nf-nutrition-note">Nutrition information is per serving. Servings per container vary by jar size.</p>
          </> : <p className="nf-nutrition-ingredients">The verified ingredient list and nutrition information for this flavor are not yet available online. Please contact us before ordering.</p>}
          <p className="nf-nutrition-note"><strong>Allergen questions?</strong> <a href="mailto:info@nectar-fusions.com">Contact us</a> before ordering to confirm ingredients and potential cross-contact. Do not feed honey to infants under 1 year of age.</p>
        </div>
      </dialog>
    </>
  );
}
