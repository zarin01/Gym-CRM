import { fail } from "@/lib/api/v1";

// Unknown /api/v1 paths get a JSON 404 (not the HTML page) so clients can parse every error.
const notFound = () => fail("not_found", "No such endpoint.");
export { notFound as GET, notFound as POST, notFound as PUT, notFound as PATCH, notFound as DELETE };
