# Changelog — ERP renovation

## Sales orders
- Removed customer name and phone from the new-order form, saved order schema and printout.
- Kept the entered-by name and initial for accountability.
- Replaced the shared counter with a persistent per-user Firestore sequence and username-tagged references to distinguish staff with the same initial.
- Order and counter now save atomically in one transaction; order IDs are UID-scoped.
- Fixed the draft-reset issue after successful save and added save-button locking/error handling.
- Added SKU to order line details and print layout.
- Preserved existing order references and records.

## UI/UX
- Added plus/minus quantity stepper with direct entry and minimum quantity validation.
- Added compact payment selection, focus-visible states, responsive controls and clearer import preview styling.
- Improved table readability and product selector labels.

## Products
- Added permanent `AGS-000001` SKU sequence for new products.
- Added admin SKU backfill for existing products without changing existing SKUs.
- Added CSV and Excel import with preview, required-field validation, duplicate detection and safe no-overwrite behavior.
- Added sample CSV download; import is capped at 249 products per transaction.

## Security and hosting
- Restricted Firestore counter access to the user's own sales counter; SKU counter is admin-only.
- Tightened order creation fields and retained create-only order records.
- Corrected project folder structure and added GitHub Pages publishing instructions.

## Manual Firebase steps / limitations
- Publish the revised `firestore.rules`.
- Deploy the updated `functions/index.js` Cloud Function.
- Add the GitHub Pages hostname to Firebase Authentication authorized domains after publishing.
- Assign missing SKUs from the Admin Products page after deploying.
- Live Firebase role, rules, concurrency and Cloud Function tests still need to be run in the project owner’s Firebase environment.
