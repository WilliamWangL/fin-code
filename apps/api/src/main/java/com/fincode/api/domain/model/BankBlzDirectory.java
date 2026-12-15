package com.fincode.api.domain.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.Setter;

/**
 * German Bankleitzahl (BLZ) directory row (V20), loaded from the Deutsche
 * Bundesbank Bankleitzahlendatei. The bic column carries the accompanying
 * BIC published in the same source record and may be null.
 */
@Getter
@Setter
@Entity
@Table(name = "bank_blz_directory")
public class BankBlzDirectory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    // The DDL declares char(8); without columnDefinition Hibernate expects varchar(8)
    // and schema validation fails on startup.
    @Column(name = "blz", nullable = false, columnDefinition = "char(8)", unique = true)
    private String blz;

    @Column(name = "bank_name", length = 512)
    private String bankName;

    @Column(name = "city", length = 128)
    private String city;

    @Column(name = "postal_code", length = 10)
    private String postalCode;

    @Column(name = "bic", length = 11)
    private String bic;

    @Column(name = "country_code", columnDefinition = "char(2)")
    private String countryCode;

    @Column(name = "created_at", insertable = false, updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", insertable = false, updatable = false)
    private LocalDateTime updatedAt;
}