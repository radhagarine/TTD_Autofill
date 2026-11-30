// BACKUP: paste into Chrome DevTools Console (Cmd+Option+J) on the TTD pilgrim-details page.
// 1) Edit the PILGRIMS below BEFORE 10 AM.  2) When the form appears, paste & press Enter.
// Gender: "Male"/"Female".  ID proof text must match the site's dropdown, e.g. "Aadhaar Card", "Passport".
const PILGRIMS = [
  { name: "FULL NAME 1", age: "40", gender: "Male",   idProofType: "Aadhaar Card", idNumber: "XXXXXXXXXXXX" },
  { name: "FULL NAME 2", age: "38", gender: "Female", idProofType: "Aadhaar Card", idNumber: "XXXXXXXXXXXX" },
];
const GENERAL = { email: "", city: "", state: "", country: "India", pincode: "" };

(async () => {
// Autofill engine for the TTD darshan booking forms.
//
// The form is React-rendered, so values must be set via the native value setter
// and accompanied by bubbling input/change/blur events for React to register them.
// Field names vary across pages, so each canonical field maps to a list of name
// "variants" matched case-insensitively. Pilgrim rows are located by a cascade of
// selectors with a name-token grouping fallback that survives class-name changes.

const PILGRIM_FIELDS = [
  { canonical: "name", variants: ["name", "fname", "fName", "firstName", "pilgrimName", "fullName"] },
  { canonical: "age", variants: ["age", "pilgrimAge", "years"] },
  { canonical: "gender", variants: ["gender", "sex", "pilgrimGender"] },
  { canonical: "idProofType", variants: ["idType", "photoIdType", "idProofType", "idCardType", "proofS", "selectedProof"] },
  { canonical: "idNumber", variants: ["idNumber", "idProofNumber", "photoIdNumber", "cardNumber", "proofId", "photoId"] },
];

const GENERAL_FIELDS = [
  { canonical: "email", variants: ["email", "pilgrimEmail", "emailAddress", "contactEmail"] },
  { canonical: "city", variants: ["city", "pilgrimCity", "townCity"] },
  { canonical: "state", variants: ["state", "pilgrimState", "stateName"] },
  { canonical: "country", variants: ["country", "pilgrimCountry", "countryName"] },
  { canonical: "pincode", variants: ["pincode", "pilgrimPincode", "zipCode", "postalCode", "pin"] },
  { canonical: "gothram", variants: ["gothram", "gotra", "pilgrimGothram"] },
];

const FORM_VARIANTS = [
  { name: "pilgrim_only", requiredFields: ["name", "age", "gender", "idProofType", "idNumber"], fieldMappings: PILGRIM_FIELDS },
  { name: "general_details", requiredFields: ["email", "city", "state", "country", "pincode"], fieldMappings: GENERAL_FIELDS },
  { name: "full_form", requiredFields: ["name", "age", "gender", "idProofType", "idNumber", "email", "city", "state", "country", "pincode"], fieldMappings: [...PILGRIM_FIELDS, ...GENERAL_FIELDS] },
];

const PILGRIM_NAME_TOKENS = [
  "fname", "name", "firstName", "fullName", "age", "years", "gender", "sex",
  "photoIdType", "idType", "idProofType", "proofS", "selectedProof",
  "idProofNumber", "idNumber", "photoIdNumber", "proofId", "photoId", "cardNumber",
];

const DROPDOWN_OPEN_WAIT_MS = 100;
const DROPDOWN_SELECT_WAIT_MS = 50;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getVariants(canonical, fieldList) {
  const field = fieldList.find((f) => f.canonical === canonical);
  return field ? field.variants : [canonical];
}

function nameMatchesPilgrimToken(name) {
  return PILGRIM_NAME_TOKENS.some((token) => name.toLowerCase().includes(token.toLowerCase()));
}

// Fallback row detection: gather pilgrim-like inputs, group them by their `id`
// attribute (TTD reuses one numeric id per pilgrim row), then for each group climb
// to the tightest ancestor that contains exactly that group's inputs and no other
// group's. Domain-agnostic, so it works even when class names differ between portals.
function groupInputsByContainer() {
  const allInputs = Array.from(document.querySelectorAll("input"));
  const matching = allInputs.filter((input) => {
    const name = input.getAttribute("name");
    return name ? nameMatchesPilgrimToken(name) : false;
  });

  const byId = new Map();
  matching.forEach((input) => {
    const id = input.getAttribute("id");
    if (id !== null) {
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push(input);
    }
  });

  const groups = Array.from(byId.entries())
    .filter(([, inputs]) => inputs.length >= 3)
    .sort(([idA], [idB]) => {
      const numA = parseInt(idA);
      const numB = parseInt(idB);
      return !isNaN(numA) && !isNaN(numB) ? numA - numB : idA.localeCompare(idB);
    });

  if (groups.length === 0) return [];

  const rows = [];
  groups.forEach(([id, inputs]) => {
    let ancestor = inputs[0].parentElement;
    let depth = 0;
    while (ancestor && depth < 15) {
      const containsAll = inputs.every((input) => ancestor.contains(input));
      const foreignInputs = Array.from(ancestor.querySelectorAll("input"))
        .filter((input) => {
          const name = input.getAttribute("name");
          return name && nameMatchesPilgrimToken(name);
        })
        .filter((input) => {
          const inputId = input.getAttribute("id");
          return inputId !== null && inputId !== id;
        });
      if (containsAll && foreignInputs.length === 0) {
        rows.push(ancestor);
        break;
      }
      ancestor = ancestor.parentElement;
      depth++;
    }
  });
  return rows;
}

function findPilgrimRows() {
  const grouped = groupInputsByContainer();
  if (grouped.length > 0) return grouped;

  for (const selector of [".table_tr"]) {
    const rows = Array.from(document.querySelectorAll(selector)).filter(
      (el) => el.querySelectorAll("input, select").length >= 3
    );
    if (rows.length > 0) return rows;
  }

  for (const selector of [
    '[class*="pilDetails_mainContainer"]',
    '[class*="pilgrimDetails_container"]',
    '[class*="pilgrim"][class*="row"]',
  ]) {
    const rows = Array.from(document.querySelectorAll(selector)).filter((el) => {
      const hasField = el.querySelector("input, select, textarea") !== null;
      const hasSiblings = (el.parentElement?.querySelectorAll(selector) || []).length > 1;
      return hasField || hasSiblings;
    });
    if (rows.length > 0) return rows;
  }

  for (const selector of ['[id*="pilgrim" i]']) {
    const rows = Array.from(document.querySelectorAll(selector));
    if (rows.length > 0) return rows;
  }

  return [];
}

function detectFormType() {
  for (const formVariant of FORM_VARIANTS) {
    let matched = 0;
    for (const canonical of formVariant.requiredFields) {
      const variants = getVariants(canonical, formVariant.fieldMappings);
      for (const variant of variants) {
        if (document.querySelector(`input[name="${variant}" i], input[name*="${variant}" i]`)) {
          matched++;
          break;
        }
      }
    }
    if (matched >= formVariant.requiredFields.length * 0.5) return formVariant;
  }
  return null;
}

function setNativeValue(input, value) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
}

function dispatchFieldEvents(el) {
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.dispatchEvent(new Event("blur", { bubbles: true }));
}

function fillInputBySelector(scope, selector, value, allowDisabled = false) {
  const input = scope.querySelector(selector);
  if (!input || value == null) return false;
  const wasDisabled = input.disabled;
  const wasReadOnly = input.readOnly;
  if (allowDisabled && wasDisabled) input.disabled = false;
  if (wasReadOnly) input.readOnly = false;
  setNativeValue(input, value);
  dispatchFieldEvents(input);
  if (wasReadOnly) input.readOnly = true;
  if (allowDisabled && wasDisabled) input.disabled = true;
  return true;
}

function fillTextField(scope, canonical, value, fieldList, allowDisabled = false) {
  if (value == null || value === "") return { field: canonical, filled: false, reason: "Empty value" };
  for (const variant of getVariants(canonical, fieldList)) {
    if (
      fillInputBySelector(scope, `input[name="${variant}" i]`, value, allowDisabled) ||
      fillInputBySelector(scope, `input[name*="${variant}" i]`, value, allowDisabled)
    ) {
      return { field: canonical, filled: true, value };
    }
  }
  return { field: canonical, filled: false, reason: "Field not found" };
}

function fillNativeSelect(scope, selector, value) {
  const select = scope.querySelector(selector);
  if (!select || value == null) return false;
  const target = value.toLowerCase().trim();
  const option = Array.from(select.options).find(
    (opt) => opt.text.toLowerCase().trim() === target || opt.value.toLowerCase().trim() === target
  );
  if (!option) return false;
  select.value = option.value;
  dispatchFieldEvents(select);
  return true;
}

async function fillCustomDropdown(scope, selector, value) {
  const input = scope.querySelector(selector);
  if (!input || value == null) return false;
  input.click();
  await wait(DROPDOWN_OPEN_WAIT_MS);
  const dropdown = input.parentElement?.querySelector(".dropdown_scroll") || document.querySelector(".dropdown_scroll");
  if (!dropdown) return false;
  const target = value.toLowerCase().trim();
  const option = Array.from(dropdown.querySelectorAll("li")).find(
    (li) => li.textContent?.trim().toLowerCase() === target
  );
  if (!option) return false;
  option.click();
  await wait(DROPDOWN_SELECT_WAIT_MS);
  return true;
}

async function fillDropdownField(scope, canonical, value, fieldList) {
  if (value == null || value === "") return { field: canonical, filled: false, reason: "Empty value" };
  for (const variant of getVariants(canonical, fieldList)) {
    if (
      fillNativeSelect(scope, `select[name="${variant}" i]`, value) ||
      fillNativeSelect(scope, `select[name*="${variant}" i]`, value) ||
      (await fillCustomDropdown(scope, `input[name="${variant}" i]`, value)) ||
      (await fillCustomDropdown(scope, `input[name*="${variant}" i]`, value))
    ) {
      return { field: canonical, filled: true, value };
    }
  }
  return { field: canonical, filled: false, reason: "Dropdown field not found" };
}

function fillGeneralDetails(general) {
  const results = [];
  results.push(fillTextField(document, "email", general.email, GENERAL_FIELDS));
  results.push(fillTextField(document, "city", general.city, GENERAL_FIELDS));
  results.push(fillTextField(document, "state", general.state, GENERAL_FIELDS));
  results.push(fillTextField(document, "country", general.country, GENERAL_FIELDS));
  results.push(fillTextField(document, "pincode", general.pincode, GENERAL_FIELDS));
  if (general.gothram) results.push(fillTextField(document, "gothram", general.gothram, GENERAL_FIELDS));
  return results;
}

async function fillPilgrimRow(row, pilgrim) {
  const results = [];
  results.push(fillTextField(row, "name", pilgrim.name, PILGRIM_FIELDS));
  results.push(fillTextField(row, "age", pilgrim.age, PILGRIM_FIELDS));
  results.push(await fillDropdownField(row, "gender", pilgrim.gender, PILGRIM_FIELDS));
  results.push(await fillDropdownField(row, "idProofType", pilgrim.idProofType, PILGRIM_FIELDS));
  results.push(fillTextField(row, "idNumber", pilgrim.idNumber, PILGRIM_FIELDS, true));
  return results;
}

async function fillSinglePilgrim(pilgrim) {
  const rows = findPilgrimRows();
  let target;

  const focused = document.activeElement;
  if (focused) target = rows.find((row) => row.contains(focused));

  if (!target) {
    target = rows.find((row) => {
      for (const variant of getVariants("name", PILGRIM_FIELDS)) {
        const input = row.querySelector(`input[name="${variant}" i], input[name*="${variant}" i]`);
        if (input && !input.value?.trim()) return true;
      }
      return false;
    });
  }

  if (!target && rows.length > 0) target = rows[0];

  return target ? { success: true, results: await fillPilgrimRow(target, pilgrim) } : { success: false };
}

async function fillAll({ general, pilgrims }) {
  detectFormType();
  const generalResults = fillGeneralDetails(general);
  const rows = findPilgrimRows();

  const pilgrimResults = [];
  let skippedPilgrims = 0;
  for (let i = 0; i < pilgrims.length; i++) {
    const row = rows[i];
    if (row) {
      pilgrimResults.push(await fillPilgrimRow(row, pilgrims[i]));
    } else {
      skippedPilgrims++;
    }
  }
  return { generalResults, pilgrimResults, skippedPilgrims };
}

const r = await fillAll({ general: GENERAL, pilgrims: PILGRIMS });
console.log("TTD fill result:", r);
})();
