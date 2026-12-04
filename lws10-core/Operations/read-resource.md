Retrieves the representation of an existing resource or the listing of a <a>container</a>.

* **Inputs**: Target identifier and optional parameters.
* **Behavior**:
    * For non-container resources, the server returns the resource content.
    * For <a>containers</a>, the server returns a listing of member resources which MAY be filtered based on <a href="#container-membership-and-authorization">authorization</a>. Listings must include core metadata for each member.
* **Outcome**: The requested representation or a notification of failure.

The read resource operation requests a resource representation with HTTP GET requests (and HEAD for header-only requests). The behavior differs depending on whether the target URL is a <a>container</a> or a non-container resource (<a>data resource</a>). Servers MUST distinguish resource types via metadata. All responses MUST include all the links described in the associated [=linkset resource=], as HTTP `Link` headers. This includes in particular links with `rel="linkset"`, `rel="up"`, and `rel="type"`.
`Link` headers whose anchor is the resource itself MAY omit the `anchor` attribute (as per [[[RFC8288#section-3.2|Section 3.2]]] of [[RFC8288]]).
Clients MAY use the Prefer header [[!RFC7240]] with the URI `https://www.w3.org/ns/lws#PreferLinkRelations` to include or omit specific relations.
Servers MUST ensure atomicity between the resource state and its metadata during reads.

**GET (non-container resource)** – *Retrieve a resource's content:*
Send GET to the resource URI for full content (if authorized). Respond with 200 OK, body containing the data, and Content-Type matching the stored media type. Servers MUST support range requests per [[!RFC7233]] for partial retrieval. Responses MUST include an `ETag` header as defined in [[RFC9110]].

**Example (GET a file):**
```
GET /alice/notes/shoppinglist.txt HTTP/1.1
Authorization: Bearer <token>
Accept: text/plain
```
This requests the content of `/alice/notes/shoppinglist.txt`, indicating that the client wants it in text form. Assuming the resource exists, is text, and the client has access:
```
HTTP/1.1 200 OK
Content-Type: text/plain; charset=UTF-8
Content-Length: 34
ETag: "abc123456"
Link: </alice/notes/shoppinglist.txt.meta>; rel="linkset"; type="application/linkset+json"
Link: </alice/notes/>; rel="up"
Link: <https://www.w3.org/ns/lws#DataResource>; rel="type"

milk
cheese
bread
guacamole
soda
chocolate bars
hash
eggs
```
The server returned the text content (34 bytes in total, as indicated by `Content-Length`). The content is exactly the stored data in the file. The `ETag: "abc123456"` is a validator for caching and conditional request purposes. The response includes `Link` headers for metadata discoverability, with mandatory fields such as `up` and `type`.

**GET (<a>container</a> resource)** – *List a <a>container</a>'s contents:*
When the target URI corresponds to a <a>container</a> (determined via metadata type), a GET request returns a listing of the <a>container</a>'s members. A response with `Content-Type: application/ld+json; profile="https://www.w3.org/ns/lws/v1"` is a <a>container representation</a> as defined in the [Container Representation](#container-representation) section; for this representation, the listing includes metadata for each member: resource identifiers (MUST), types (MUST), representations (MUST for DataResources), each with a media type (MUST) and a size (SHOULD), and modification timestamps (SHOULD).

**Example (GET a container):** assuming the <a>container</a> exists and the client has access. The tabs show the same request in different media types; see [](#content-negotiation).

<div class="example-tabs">
<div data-tab="application/ld+json (LWS profile)">

Request:

```http
GET /alice/notes/ HTTP/1.1
Authorization: Bearer <token>
Accept: application/ld+json; profile="https://www.w3.org/ns/lws/v1"
```

Response headers:

```http
HTTP/1.1 200 OK
Content-Type: application/ld+json; profile="https://www.w3.org/ns/lws/v1"
ETag: "container-etag-789"
Link: </alice/notes/.meta>; rel="linkset"; type="application/linkset+json"
Link: </alice/>; rel="up"
Link: <https://www.w3.org/ns/lws#Container>; rel="type"
```

Response body:

```json
{
  "@context": "https://www.w3.org/ns/lws/v1",
  "id": "/alice/notes/",
  "type": "Container",
  "totalItems": 2,
  "items": [
    {
      "type": "DataResource",
      "id": "/alice/notes/shoppinglist.txt",
      "representations": [{
        "format": "text/plain",
        "size": 47
      }],
      "modified": "2025-11-24T12:00:00Z"
    },
    {
      "type": ["DataResource", "http://example.org/customType"],
      "id": "/alice/notes/todo.json",
      "representations": [{
        "format": "application/json",
        "size": 2048
      }],
      "modified": "2025-11-24T13:00:00Z"
    }
  ]
}
```

</div>

<div data-tab="text/turtle (LWS profile)">

Request:

```http
GET /alice/notes/ HTTP/1.1
Authorization: Bearer <token>
Accept: text/turtle; profile="https://www.w3.org/ns/lws/v1"
```

Response headers:

```http
HTTP/1.1 200 OK
Content-Type: text/turtle; profile="https://www.w3.org/ns/lws/v1"
ETag: "container-etag-789"
Link: </alice/notes/.meta>; rel="linkset"; type="application/linkset+json"
Link: </alice/>; rel="up"
Link: <https://www.w3.org/ns/lws#Container>; rel="type"
```

Response body:

```nohighlight
@prefix lws: <https://www.w3.org/ns/lws#> .
@prefix dcterms: <http://purl.org/dc/terms/> .
@prefix schema: <http://schema.org/> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

<> a lws:Container ;
  lws:totalItems 2 ;
  lws:items <shoppinglist.txt>, <todo.json> .

<shoppinglist.txt> a lws:DataResource ;
  lws:representations [
    dcterms:format "text/plain" ;
    schema:size "47"^^xsd:long
  ] ;
  dcterms:modified "2025-11-24T12:00:00Z"^^xsd:dateTime .

<todo.json> a lws:DataResource, <http://example.org/customType> ;
  lws:representations [
    dcterms:format "application/json" ;
    schema:size "2048"^^xsd:long
  ] ;
  dcterms:modified "2025-11-24T13:00:00Z"^^xsd:dateTime .
```

</div>

</div>

In this example, `/alice/notes/` is a <a>container</a>. The response uses JSON-LD with the LWS context, listing members with required metadata. Each item includes its `type`, `id`, and `modified` timestamp, along with a `representations` array that gives the `format` and `size` of each described representation.

In all cases, the server MUST include the following metadata in the response headers: an `ETag` header as defined in [[RFC9110]], and `Link` headers with `rel="linkset"`, `rel="up"`, and `rel="type"` indicating it is a <a>container</a>.

**HEAD (any resource or <a>container</a>)** – *Headers/metadata only:*
The LWS server MUST support HEAD [[RFC9110]] for both <a>containers</a> and non-containers, returning the same headers as GET (including `Content-Type`, `Link` for metadata) but without a body. This enables metadata retrieval without transferring content.

**Caching and Conditional Requests:** LWS leverages HTTP caching semantics. Servers SHOULD support conditional requests as defined in [[RFC9110]], including mechanisms such as entity tags (`ETags`) and date-based validators (like `If-Modified-Since` headers). If the resource or <a>container</a> listing has not changed, respond with `304 Not Modified` to avoid redundant transfers.
