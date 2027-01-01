// Wraps an async route handler so a rejected promise reaches Express's error
// pipeline instead of hanging the request.
//
// Express 5 forwards rejections from async handlers automatically, so this is
// mostly documentation of intent - but it also means a handler can `throw
// ApiError.forbidden(...)` at any depth and get a correct response, which
// removes the try/catch-and-console.error block from the top of every
// controller function.

const asyncHandler = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
};

module.exports = asyncHandler;
