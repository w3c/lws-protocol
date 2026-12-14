<div class=issue>
this section is currently kept unnumbered (with class "introductory")
so that it does not change the numbering of other section,
and therefore keeps the HTML-diff free of cluter.
But the goal is to eventually number it normally.
</div>

An LWS [=storage=] manages different kinds of metadata for [=storage resources=]. More specifically, metadata about a given [=container=] or [=data resource=] (identified below as the *resource of interest* or RoI) are available in the following resources:

* The representation of the <abbr title="resource of interest">RoI</abbr>'s parent [=container=] includes some technical metadata (such as the last modification date or the size of a given representation, see Section [](#contained-resource-description) and [](#representation-description)), that are entirely managed by the server. It may also contain some of the properties described in the [=description resource=] (see below).

* The linkset resource (see Section [](#linkset-resource)) is an auxiliary resource of the <abbr title="resource of interest">RoI</abbr>, that contains relations to other resources, described according to [[RFC9264]]. Those relations are also available as HTTP `Link` headers (Section 3 of [[RFC8288]]) when requesting the <abbr title="resource of interest">RoI</abbr>. This resource is partially manageable by clients, with some constraints imposed by this specification and by the server's implementation.

* The description resource (see Section [](#auxiliary-description-resource)) is an auxiliary resource of the <abbr title="resource of interest">RoI</abbr>, that contains arbitrary RDF metadata [[RDF-CONCEPTS]] about the <abbr title="resource of interest">RoI</abbr>.


## Linkset resource

The role of the [=linkset resource=] is to allow clients to manage the
`Link` headers associated with its [=primary resource=].

Every [=container=] or [=data resource=] MUST have an associated [=linkset resource=],
which is created at the same time as the [=primary resource=] itself,
and is only deleted when the primary resource is deleted.
The linkset resource MUST be available as `application/linkset+json` [[RFC9264]],
and MAY be available in other media types via content-negotiation.

The metadata contained in this resource can be accessed and modified in two ways:
* by interacting directly with the [=linkset resource=]
* via the `Link` headers of its [=primary resource=],
  as described in Sections [[[#read-resource]]] and [[[#update-resource]]].

The content of the [=linkset resource=] is a set of web links [[RFC8288]],
with a relation type, a target, a context (or anchor), and optional target attributes.
In the `application/linkset+json` representation of the [=linkset resource=], all "link context objects" (Section 4.2.2 of [[RFC9264]]) MUST have an explicit `anchor` member.

This specification distinguishes two kinds of links, determined by their relation type: server-managed links, and user-defined links.
Server implementations MAY consider as server-managed more relation types than the one listed in this specification.

<div class=issue>
I did not constrain *which* relation types an implementation may chose to consider as server-managed, but some guidance is probably needed to decide when to use implementation-specific relation types, and when to reuse existing ones for better interop.

My intuition is that if the implementation *limits* what clients can do with a rel-type, then using an externally defined rel-type is probably a bad idea (because some applications may want to use this rel-type in a way that is not supported by the implementation).

On the other hand, if the implementation manages the rel-type in a way that remains flexible for clients (e.g. provide a default value, but allow overriding), then it is probably OK to use an existing rel-type if it makes sense.
</div>

<div class=issue>
In the current text, types are restricted based on their relation type *solely*.

A more permissive approach would be to allow those rel-type to be freely used if their *anchor* is not the primary resource.
But I'm concerned that this would create a foot shooter for clients (e.g. a client naively looking for the "up" relation may pick the wrong one if they do not check the anchor as well).
</div>

### Read-only server-managed links

Links described in this section can not be modified by clients. Any attempt by a client to modify them is an error and MUST be rejected as such by the server.

The following restricted links relation types MUST have exactly one link in every [=linkset resource=], with the [=primary resource=] as their anchor.

* **`linkset`**: the target MUST be the [=linkset resource=] itself.

* **`decribedBy`**: the target MUST be the [=auxiliary description resource=] of the linkset's primary resource.

* **`https://www.w3.org/ns/lws#storage`**: the target MUST be the [=storage description resource=].

### Modifiable server-managed links

Links described in this section can be modified by clients, within limits described by this specification.

* **`type`**: This relation type MUST have one target which is `https://www.w3.org/ns/lws#Container` if the [=primary resource=] is a [=container=], or `https://www.w3.org/ns/lws#DataResource` if the primary resource is a [=data resources=]. This relation type MUST NOT have both `https://www.w3.org/ns/lws#Container` and `https://www.w3.org/ns/lws#DataResource`. It MAY have additional targets, managed by clients, but server implementations MAY restrict the use of other target URIs.

  <div class=issue>
    Should we define a capability for servers to declare which types they restrict (so that clients are not suprised if they encounter problems)?
  </div>

* **`up`**: there MUST be exactly one link with this relation type in every [=linkset resource=] (with one exception, see below). The anchor MUST be the [=primary resource=], and the target MUST be its parent [=container=].
  Section [[[#moving-resources]]] describes when and how this link can be modified by a client.
  As an exception, the [=storage root=]'s [=linkset resource=] MUST NOT contain that link.


### User-defined links

Links with any relation type that is not server-managed MAY be freely added or removed by clients in the [=linkset resource=], including links with anchors different from the primary resource.


### Example

<div class=issue>TODO put an example linkset here</div>



## Auxiliary description resource

The role of the [=auxiliary description resource=] is to allow clients to attach arbitrary metadata to a [=primary resource=].

Every [=container=] or [=data resource=] MUST have an associated [=description resource=], which is created at the same time as the [=primary resource=] itself, and is only deleted when the primary resource is deleted. The descripton resource MUST be available as `text/turtle` [[RDF12-TURTLE]], and MAY be available in other media types via content-negotiation.

Implementations MAY conflate a [=data resource=] and its [=description resource=] if the data resource is guaranteed to always have a representation with the `text/turtle` media type.


### Enriching contained resource descriptions

The [=auxiliary description resource=] can be used to indirectly enrich the metadata describing the [=primary resource=] in its parent [=container=]'s representation,
if the server implementation supports this feature.

Implementations supporting this feature MUST declare a list of <dfn>exposed properties</dfn> (a list of IRIs) in its storage description with an [`ExposedMetadata` capability ](#capability-exposedmetadata).

The `text/turtle` representation of the [=description resource=] conveys an RDF graph [[RDF-CONCEPTS]], which is a set of triples of the form *subject* *predicate* *object*. The subset of those triples that have the [=primary resource=] IRI as subject, and one of the [=exposed properties=] as predicate, MAY be included in the the [=container=]'s representation, under the contained resource description for the [=primary resource=]. The predicates MUST be serialized as full IRIs. The objects MUST be serialized in a way that, in JSON-LD processing, results in the same RDF object (See Section [[[JSON-LD11-API#object-to-rdf-conversion]]] of [[JSON-LD11-API]]).

<div class=issue>
The representation of the object is deliberately underspecified.
For example, a rdfs:seeAlso relationship would typically contain IRIs.
An implementation may serialize it as

```
"http://www.w3.org/2000/01/rdf-schema#seeAlso": {"@id": "http://example.org/"}
```

but another implementation may serialize it as

```
"http://www.w3.org/2000/01/rdf-schema#seeAlso": "http://example.org/"
```

and include a custom context to ensure that the value is interpreted as an IRI.

Note that properties are constrained to be full IRIs to avoid clashes with future short names introduced by this spec. This makes it clear which properties are "user-defined" vs. part of LWS.
</div>


### Example

<div class=issue>
TODO example of description in turtle, and how it may be serialized in the container's representation
</div>
