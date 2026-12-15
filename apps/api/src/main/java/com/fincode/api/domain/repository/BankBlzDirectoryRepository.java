package com.fincode.api.domain.repository;

import com.fincode.api.domain.model.BankBlzDirectory;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BankBlzDirectoryRepository extends JpaRepository<BankBlzDirectory, Long> {

    Optional<BankBlzDirectory> findByBlz(String blz);
}