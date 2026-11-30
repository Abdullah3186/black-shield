# black-shield
### Tracked installs

In Firebase Realtime Database rules, add an `installs` entry alongside
`visitors`. Copy the existing admin-only `.read` expression from
`visitors` into the new entry. Keep the rest of the deployed rules intact.
Use the following child rule so anonymous clients can only record their own
installation marker.

```json
{
  "$uid": {
    ".write": "auth != null && auth.uid === $uid && auth.token.firebase.sign_in_provider === 'anonymous' && newData.val() === true",
    ".validate": "newData.val() === true"
  }
}
```

Before release, verify that anonymous clients can write `true` at their own
`installs/$uid`, that they cannot read the collection or write another user's
marker, and that the admin account can read the collection. The dashboard
counts distinct tracked browser identities. It starts collecting after
release and depends on browser support for the `appinstalled` event.
