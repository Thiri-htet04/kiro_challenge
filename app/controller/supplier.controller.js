const Supplier = require("../models/supplier.model.js");


const {body, validationResult} = require("express-validator");


exports.create = [

    // Validate and sanitize the name field.
    body('name', 'The student name is required').trim().isLength({min: 1}).escape(),
    body('address', 'The student address is required').trim().isLength({min: 1}).escape(),
    body('city', 'The student city is required').trim().isLength({min: 1}).escape(),
    body('state', 'The student state is required').trim().isLength({min: 1}).escape(),
    body('email', 'A valid email address is required').trim().isEmail().normalizeEmail(),
    body('phone', 'Phone number should be 10 digit number plus optional country code').trim().isMobilePhone().escape(),

    // Process request after validation and sanitization.
    (req, res, next) => {

        // Extract the validation errors from a request.
        const errors = validationResult(req);

        // Create a genre object with escaped and trimmed data.
        const supplier = new Supplier(req.body);

        if (!errors.isEmpty()) {
            // There are errors. Render the form again with sanitized values/error messages.
            res.render('supplier-add', {title: 'Create Genre', supplier: supplier, errors: errors.array()});
        } else {
            // Data from form is valid., save to db
            Supplier.create(supplier, (err, data) => {
                if (err)
                    res.render("500", {message: `Error occurred while creating the Student.`});
                else res.redirect("/students");
            });
        }
    }
];

exports.findAll = (req, res) => {
    // Helper: escape HTML special characters for XSS prevention
    const escapeHtml = (str) => {
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#x27;");
    };

    // Extract query parameters (default to empty string if not provided)
    let search = (req.query.search || "").trim();
    let city = (req.query.city || "").trim();
    let state = (req.query.state || "").trim();

    // Escape HTML special characters
    search = escapeHtml(search);
    city = escapeHtml(city);
    state = escapeHtml(state);

    // Truncate values exceeding max length (100 for search/city, 50 for state)
    search = search.substring(0, 100);
    city = city.substring(0, 100);
    state = state.substring(0, 50);

    // Sort parameters — allowlist enforced in the model
    const SORTABLE_COLS = ['name', 'city', 'state', 'email', 'phone'];
    const sort = SORTABLE_COLS.includes(req.query.sort) ? req.query.sort : 'name';
    const dir  = req.query.dir === 'desc' ? 'desc' : 'asc';
    // Next direction is the opposite of current (for toggle links in view)
    const nextDir = dir === 'asc' ? 'desc' : 'asc';

    // Build per-column sort metadata for the view (named keys, Mustache-friendly)
    const buildSortCol = (col, s, c, st) => {
        const isActive = sort === col;
        const colDir   = isActive ? nextDir : 'asc';
        const arrow    = isActive ? (dir === 'asc' ? ' ▲' : ' ▼') : '';
        const params   = new URLSearchParams({sort: col, dir: colDir});
        if (s)  params.set('search', s);
        if (c)  params.set('city', c);
        if (st) params.set('state', st);
        return { arrow, sortUrl: '/students/?' + params.toString() };
    };
    const buildCols = (s, c, st) => ({
        colName:  buildSortCol('name',  s, c, st),
        colCity:  buildSortCol('city',  s, c, st),
        colState: buildSortCol('state', s, c, st),
        colEmail: buildSortCol('email', s, c, st),
        colPhone: buildSortCol('phone', s, c, st),
    });

    // Determine if any filter is active (non-empty after trimming)
    const hasFilters = search.length > 0 || city.length > 0 || state.length > 0;

    if (hasFilters) {
        const filters = {search, city, state};
        Supplier.search(filters, sort, dir, (err, data) => {
            if (err)
                res.render("500", {message: "There was a problem retrieving the list of students"});
            else {
                const noResults = data.length === 0;
                const studentCount = data.length;
                const studentLabel = studentCount === 1 ? "student" : "students";
                const cols = buildCols(search, city, state);
                res.render("supplier-list-all", {
                    students: data, studentCount, studentLabel,
                    search, city, state, noResults,
                    sort, dir, nextDir, ...cols
                });
            }
        });
    } else {
        Supplier.getAll(sort, dir, (err, data) => {
            if (err)
                res.render("500", {message: "There was a problem retrieving the list of students"});
            else {
                const studentCount = data.length;
                const studentLabel = studentCount === 1 ? "student" : "students";
                const cols = buildCols(search, city, state);
                res.render("supplier-list-all", {
                    students: data, studentCount, studentLabel,
                    search, city, state, noResults: false,
                    sort, dir, nextDir, ...cols
                });
            }
        });
    }
};

exports.findOne = (req, res) => {
    Supplier.findById(req.params.id, (err, data) => {
        if (err) {
            if (err.kind === "not_found") {
                res.status(404).render("404", {});
            } else {
                res.render("500", {message: `Error retrieving student with id ${req.params.id}`});
            }
        } else res.render("supplier-update", {supplier: data});
    });
};


exports.update = [

    // Validate and sanitize the name field.
    body('name', 'The student name is required').trim().isLength({min: 1}).escape(),
    body('address', 'The student address is required').trim().isLength({min: 1}).escape(),
    body('city', 'The student city is required').trim().isLength({min: 1}).escape(),
    body('state', 'The student state is required').trim().isLength({min: 1}).escape(),
    body('email', 'A valid email address is required').trim().isEmail().normalizeEmail(),
    body('phone', 'Phone number should be 10 digit number plus optional country code').trim().isMobilePhone().escape(),

    // Process request after validation and sanitization.
    (req, res, next) => {

        // Extract the validation errors from a request.
        const errors = validationResult(req);

        // Create a genre object with escaped and trimmed data.
        const supplier = new Supplier(req.body);

        if (!errors.isEmpty()) {
            // There are errors. Render the form again with sanitized values/error messages.
            res.render('supplier-update', {supplier: supplier, errors: errors.array()});
        } else {
            // Data from form is valid., save to db
            Supplier.updateById(
                req.body.id,
                supplier,
                (err, data) => {
                    if (err) {
                        if (err.kind === "not_found") {
                            res.status(404).send({
                                message: `Student with id ${req.body.id} Not found.`
                            });
                        } else {
                            res.render("500", {message: `Error updating Student with id ${req.body.id}`});
                        }
                    } else res.redirect("/students");
                }
            );
        }
    }
];

exports.remove = (req, res) => {
    Supplier.delete(req.params.id, (err, data) => {
        if (err) {
            if (err.kind === "not_found") {
                res.status(404).render("404", {});
            } else {
                res.render("500", {message: `Could not delete Student with id ${req.params.id}`});
            }
        } else res.redirect("/students");
    });
};

exports.removeAll = (req, res) => {
    Supplier.removeAll((err, data) => {
        if (err)
            res.render("500", {message: `Some error occurred while removing all students.`});
        else res.send({message: `All students were deleted successfully!`});
    });
};