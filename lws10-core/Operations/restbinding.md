For each core operation (create, read, update, delete), we describe the HTTP method(s) to use, required headers or other special considerations (including content negotiation, pagination for container listings, and conditional requests), and what the server should do and return. Standard HTTP status codes are used to indicate outcomes with additional mappings for scenarios such as quota exceeded (`507 Insufficient Storage`) or precondition failures (`412 Precondition Failed`). The binding tries to adhere to HTTP/1.1 and relevant RFCs (such as [[!RFC7231]] for HTTP semantics, [[!RFC7233]] for range requests, [[!RFC5789]] for PATCH, [[!RFC8288]] for Web Linking, and [[!RFC9264]] for Link Sets) so that it integrates naturally with web standards. Discoverability is emphasized through mechanisms like `Link` headers and `WWW-Authenticate` headers on `401` responses, avoiding hardcoded URI locations. Metadata integration is required across operations, ensuring atomicity and use of Link Sets for server-managed and user-managed properties.

<div class=issue>
I removed the "Operations > Resource metadata" section, as it is mostly superceded by the new "Metadata" section.

A few elements, however, were not included in the new "Metadata" section because they really belong in the "Operation" section, but I think they would be better "weaved" into the other sections (Create, Read, Update...). See also <a href="https://github.com/w3c/lws-protocol/issues/322">issue 322</a>.

Namely, those were:
<ul>
<li>Linkset resources MUST support PATCH (as `application/json-patch+json`) and MAY support additional PATCH format, they MAY support PUT; clients should not assume that PUT is supported
<li>Linkset resources MUST advertise the methods they allow with `Allow:` and the patch format they support with `Accept-patch:` (<strong>why not all storage resource, BTW?</strong>)
</ul>
</div>

**Note:** As all examples in this specifications, examples given in this section (HTTP request and response snippets) are **non-normative**, meant to illustrate typical usage. The actual requirements are stated in the descriptive text and tables. Also, while this binding covers HTTP (as the initial target protocol), the LWS operations could in principle be bound to other protocols in the future. Media type requirements for <a>container</a> representations are defined in [](#lws-media-type).
